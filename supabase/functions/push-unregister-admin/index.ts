// NINH XA SO V1 - Admin push unsubscribe
// Requires a valid Supabase session belonging to the single approved admin UID.
import { createClient } from "npm:@supabase/supabase-js@2";

// Set NX_ALLOWED_ORIGIN to the exact deployed app origin in each environment.
const allowedOrigin = Deno.env.get("NX_ALLOWED_ORIGIN") || "https://todanphoninhxa-ship-it.github.io";
const ADMIN_UID_BY_PROJECT: Record<string, string> = {
  myxzhantovuukuxqldah: "2f555bd7-d87e-4f02-9ac4-553745e5ba3b",
  pvjailftlbtmwbtkxovg: "96770e00-51d0-494e-91f9-12d2f2dd58fa",
};
function getAdminUidForCurrentProject(): string {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  try {
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0] || "";
    return ADMIN_UID_BY_PROJECT[projectRef] || "";
  } catch {
    return "";
  }
}
const ADMIN_UID = getAdminUidForCurrentProject();
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (req.headers.get("origin") !== allowedOrigin) return json({ error: "Origin not allowed" }, 403);

  const authorization = req.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await authClient.auth.getUser();
  if (error || data.user?.id !== ADMIN_UID) return json({ error: "Admin access required" }, 403);

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > 4096) return json({ error: "Request body too large" }, 413);

  let body: { subscriptionId?: string };
  try {
    const raw = await req.text();
    if (raw.length > 4096) return json({ error: "Request body too large" }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Invalid request body" }, 400);
  }
  const id = typeof body.subscriptionId === "string" ? body.subscriptionId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: "Invalid subscription ID" }, 400);
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: updated, error: updateError } = await db.from("push_subscriptions")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", id).eq("audience", "admin").eq("admin_user_id", ADMIN_UID)
    .select("id").maybeSingle();
  if (updateError) return json({ error: "Could not unsubscribe admin device" }, 500);
  if (!updated) return json({ error: "Admin subscription not found" }, 404);
  return json({ success: true });
});
