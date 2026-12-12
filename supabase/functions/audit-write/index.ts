import { createClient } from "npm:@supabase/supabase-js@2";
import { matchesExisting, validateAuditBody } from "./audit-core.ts";

const allowedOrigin=Deno.env.get("NX_ALLOWED_ORIGIN")||"https://ninhxaso-staging.vercel.app";
const corsHeaders={
  "Access-Control-Allow-Origin":allowedOrigin,
  "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Access-Control-Expose-Headers":"Retry-After",
};
const json=(body:unknown,status=200,extraHeaders:Record<string,string>={})=>
  new Response(JSON.stringify(body),{status,headers:{...corsHeaders,...extraHeaders,"Content-Type":"application/json"}});
const apiError=(code:string,message:string,status:number,retryable=false,headers:Record<string,string>={})=>
  json({error:{code,message,retryable}},status,headers);
const MAX_BODY_BYTES=32*1024;

const ADMIN_UID_BY_PROJECT:Record<string,string>={
  myxzhantovuukuxqldah:"2f555bd7-d87e-4f02-9ac4-553745e5ba3b",
  pvjailftlbtmwbtkxovg:"96770e00-51d0-494e-91f9-12d2f2dd58fa",
};
function getAdminUid():string {
  try { return ADMIN_UID_BY_PROJECT[new URL(Deno.env.get("SUPABASE_URL")||"").hostname.split(".")[0]]||""; }
  catch { return ""; }
}
const ADMIN_UID=getAdminUid();

// Per-isolate guard only; this is not a durable/global rate limiter.
const rateWindow=new Map<string,{start:number;count:number}>();
function consumeRateLimit(actorId:string):number|null {
  const now=Date.now(),entry=rateWindow.get(actorId);
  if (!entry||now-entry.start>=60_000) {
    rateWindow.set(actorId,{start:now,count:1});
    return null;
  }
  entry.count++;
  if (entry.count<=120) return null;
  return Math.max(1,Math.ceil((entry.start+60_000-now)/1000));
}
function isTemporaryServiceError(error:unknown):boolean {
  if (!error||typeof error!=="object") return false;
  const item=error as Record<string,unknown>;
  const code=String(item.code||"");
  const status=Number(item.status||0);
  const name=String(item.name||"");
  return status>=500 || /RetryableFetch/i.test(name) ||
    /^(08|53|57)/.test(code) || code==="PGRST000" || code==="PGRST002";
}

Deno.serve(async(req:Request)=>{
  if (req.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
  if (req.method !== "POST") return apiError("METHOD_NOT_ALLOWED","Method not allowed.",405,false);
  if (req.headers.get("origin")!==allowedOrigin) return apiError("FORBIDDEN","Origin not allowed.",403,false);
  const contentType=(req.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
  if (contentType!=="application/json") return apiError("UNSUPPORTED_MEDIA_TYPE","Content-Type must be application/json.",415,false);
  const authorization=req.headers.get("authorization")||"";
  if (!authorization.startsWith("Bearer ")) return apiError("UNAUTHENTICATED","Authentication required.",401,false);

  const url=Deno.env.get("SUPABASE_URL"),anonKey=Deno.env.get("SUPABASE_ANON_KEY"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url||!anonKey||!serviceKey||!ADMIN_UID) return apiError("AUDIT_SERVICE_UNAVAILABLE","Audit service configuration is unavailable.",503,true);

  let authData;
  try {
    const authClient=createClient(url,anonKey,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
    const authResult=await authClient.auth.getUser();
    if (authResult.error) {
      return isTemporaryServiceError(authResult.error)
        ? apiError("AUDIT_SERVICE_UNAVAILABLE","Authentication service is temporarily unavailable.",503,true)
        : apiError("UNAUTHENTICATED","Authentication required.",401,false);
    }
    if (!authResult.data.user) return apiError("UNAUTHENTICATED","Authentication required.",401,false);
    authData=authResult.data;
  } catch {
    return apiError("AUDIT_SERVICE_UNAVAILABLE","Authentication service is temporarily unavailable.",503,true);
  }
  if (authData.user.id!==ADMIN_UID) return apiError("FORBIDDEN","Admin access required.",403,false);

  const retryAfter=consumeRateLimit(authData.user.id);
  if (retryAfter!==null) return apiError("RATE_LIMITED","Too many audit requests.",429,true,{"Retry-After":String(retryAfter)});

  const contentLength=Number(req.headers.get("content-length")||0);
  if (Number.isFinite(contentLength)&&contentLength>MAX_BODY_BYTES) return apiError("PAYLOAD_TOO_LARGE","Request body is too large.",413,false);
  let raw="";
  try { raw=await req.text(); } catch { return apiError("INVALID_REQUEST","Invalid request body.",400,false); }
  if (new TextEncoder().encode(raw).byteLength>MAX_BODY_BYTES) return apiError("PAYLOAD_TOO_LARGE","Request body is too large.",413,false);
  let body:unknown;
  try { body=JSON.parse(raw); } catch { return apiError("INVALID_REQUEST","Invalid JSON.",400,false); }

  const validated=validateAuditBody(body);
  if (!validated.ok) return apiError("INVALID_REQUEST",validated.error,400,false);
  const input=validated.input;
  const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const row={
    id:input.event_id,request_id:input.request_id,actor_user_id:authData.user.id,
    actor_email:authData.user.email??null,action:input.action,detail:input.detail,module:input.module,
    entity_type:input.entity_type,entity_id:input.entity_id,before_data:input.before_data,
    after_data:input.after_data,reason:input.reason,result:"success",source:"web",created_at:new Date().toISOString(),
  };
  let insertError;
  try {
    const result=await db.from("audit_logs").insert(row);
    insertError=result.error;
  } catch {
    return apiError("AUDIT_SERVICE_UNAVAILABLE","Audit database is temporarily unavailable.",503,true);
  }
  if (!insertError) return json({status:"RECORDED",event_id:input.event_id},201);

  if (insertError.code==="23505") {
    let existing,readError;
    try {
      const result=await db.from("audit_logs").select("id,actor_user_id,actor_email,action,detail,module,entity_type,entity_id,request_id,before_data,after_data,reason").eq("id",input.event_id).maybeSingle();
      existing=result.data; readError=result.error;
    } catch {
      return apiError("AUDIT_SERVICE_UNAVAILABLE","Could not verify the existing audit event.",503,true);
    }
    if (readError) {
      return isTemporaryServiceError(readError)
        ? apiError("AUDIT_SERVICE_UNAVAILABLE","Could not verify the existing audit event.",503,true)
        : apiError("AUDIT_WRITE_FAILED","Could not verify the existing audit event.",500,true);
    }
    if (existing&&matchesExisting(existing,input,authData.user.id)) return json({status:"ALREADY_RECORDED",event_id:input.event_id},200);
    return apiError("IDEMPOTENCY_KEY_REUSED","Event ID has already been used for a different event.",409,false);
  }
  return isTemporaryServiceError(insertError)
    ? apiError("AUDIT_SERVICE_UNAVAILABLE","Audit database is temporarily unavailable.",503,true)
    : apiError("AUDIT_WRITE_FAILED","Could not write audit event.",500,true);
});

