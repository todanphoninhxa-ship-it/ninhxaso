import { createClient } from "npm:@supabase/supabase-js@2";
import { matchesExisting, validateAuditBody } from "./audit-core.ts";

const allowedOrigin=Deno.env.get("NX_ALLOWED_ORIGIN")||"https://ninhxaso-staging.vercel.app";
const corsHeaders={
  "Access-Control-Allow-Origin":allowedOrigin,
  "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
const ADMIN_UID_BY_PROJECT:Record<string,string>={
  myxzhantovuukuxqldah:"2f555bd7-d87e-4f02-9ac4-553745e5ba3b",
  pvjailftlbtmwbtkxovg:"96770e00-51d0-494e-91f9-12d2f2dd58fa",
};
function getAdminUid():string {
  try { return ADMIN_UID_BY_PROJECT[new URL(Deno.env.get("SUPABASE_URL")||"").hostname.split(".")[0]]||""; }
  catch { return ""; }
}
const ADMIN_UID=getAdminUid();
// Per-isolate guard only; it is not a durable/global rate limiter.
const rateWindow=new Map<string,{start:number;count:number}>();
function allowRequest(actorId:string):boolean {
  const now=Date.now(),entry=rateWindow.get(actorId);
  if (!entry||now-entry.start>=60_000) { rateWindow.set(actorId,{start:now,count:1}); return true; }
  entry.count++; return entry.count<=120;
}
Deno.serve(async(req:Request)=>{
  if (req.method === "OPTIONS") return new Response("ok",{headers:corsHeaders});
  if (req.method !== "POST") return json({error:"Method not allowed"},405);
  if (req.headers.get("origin") !== allowedOrigin) return json({error:"Origin not allowed"},403);
  const authorization=req.headers.get("authorization")||"";
  if(!authorization.startsWith("Bearer ")) return json({error:"Authentication required"},401);
  const url=Deno.env.get("SUPABASE_URL"),anonKey=Deno.env.get("SUPABASE_ANON_KEY"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anonKey||!serviceKey||!ADMIN_UID) return json({error:"Server configuration is incomplete"},500);
  const authClient=createClient(url,anonKey,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authError}=await authClient.auth.getUser();
  if(authError||!authData.user) return json({error:"Authentication required"},401);
  if(authData.user.id!==ADMIN_UID) return json({error:"Admin access required"},403);
  if(!allowRequest(authData.user.id)) return json({error:"Too many audit requests"},429);
  const contentLength=Number(req.headers.get("content-length")||0);
  if(contentLength>24_000) return json({error:"Request body too large"},413);
  let raw="";
  try { raw=await req.text(); } catch { return json({error:"Invalid request body"},400); }
  if(new TextEncoder().encode(raw).byteLength>24_000) return json({error:"Request body too large"},413);
  let body:unknown;
  try { body=JSON.parse(raw); } catch { return json({error:"Invalid JSON"},400); }
  const validated=validateAuditBody(body);
  if(!validated.ok) return json({error:validated.error},400);
  const input=validated.input;
  const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const actorEmail=authData.user.email??null;
  const row={
    id:input.event_id, request_id:input.request_id, actor_user_id:authData.user.id,
    actor_email:actorEmail, action:input.action, detail:input.detail, module:input.module,
    entity_type:input.entity_type, entity_id:input.entity_id,
    before_data:input.before_data, after_data:input.after_data, reason:input.reason,
    result:"success", source:"web", created_at:new Date().toISOString(),
  };
  const {error:insertError}=await db.from("audit_logs").insert(row);
  if(!insertError) return json({status:"RECORDED",event_id:input.event_id});
  if(insertError.code==="23505") {
    const {data:existing,error:readError}=await db.from("audit_logs")
      .select("id,actor_user_id,actor_email,action,detail,module,entity_type,entity_id,request_id,before_data,after_data,reason")
      .eq("id",input.event_id).maybeSingle();
    if(readError) return json({error:"Could not verify existing audit event"},500);
    if(existing&&matchesExisting(existing,input,authData.user.id)) return json({status:"ALREADY_RECORDED",event_id:input.event_id});
    return json({error:"Idempotency key was already used for a different event"},409);
  }
  return json({error:"Could not write audit event"},500);
});
