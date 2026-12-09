// NINH XA SO V1 - Admin Web Push subscription registration
// Deploy only after staging review. Verifies Supabase JWT and fixed admin UID server-side.
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = "https://todanphoninhxa-ship-it.github.io";
const ADMIN_UID = "96770e00-51d0-494e-91f9-12d2f2dd58fa";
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
  const expectedPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  if (!url || !anonKey || !serviceKey || !expectedPublicKey) return json({ error: "Server configuration is incomplete" }, 500);

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || authData.user?.id !== ADMIN_UID) return json({ error: "Admin access required" }, 403);

  let body: { applicationServerKey?: string; subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } };
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const suppliedApplicationKey = typeof body.applicationServerKey === "string"
    ? body.applicationServerKey.replace(/=+$/g, "") : "";
  if (!suppliedApplicationKey || suppliedApplicationKey !== expectedPublicKey.replace(/=+$/g, "")) {
    return json({ error: "Subscription was not created with this application's VAPID public key" }, 400);
  }
  const sub = body.subscription;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: "Invalid subscription" }, 400);
  let endpoint: URL;
  try { endpoint = new URL(sub.endpoint); } catch { return json({ error: "Invalid endpoint" }, 400); }
  if (endpoint.protocol !== "https:" || sub.endpoint.length > 2048 ||
      sub.keys.p256dh.length < 20 || sub.keys.p256dh.length > 256 ||
      sub.keys.auth.length < 10 || sub.keys.auth.length > 128) {
    return json({ error: "Subscription fields are invalid" }, 400);
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: existing, error: lookupError } = await db
    .from("push_subscriptions").select("id, audience, admin_user_id, p256dh, auth_key").eq("endpoint", sub.endpoint).maybeSingle();
  if (lookupError) return json({ error: "Could not check existing subscription" }, 500);
  if (existing && (existing.audience !== "admin" || existing.admin_user_id !== ADMIN_UID ||\n      existing.p256dh !== sub.keys.p256dh || existing.auth_key !== sub.keys.auth)) {
    return json({ error: "This browser subscription is already assigned to another role" }, 409);
  }

  const values = {
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth_key: sub.keys.auth,
    audience: "admin",
    admin_user_id: ADMIN_UID,
    device_token_hash: null,
    is_active: true,
    updated_at: new Date().toISOString(),
    last_seen_at: new Date().toISOString(),
  };
  const write = existing
    ? await db.from("push_subscriptions").update(values).eq("id", existing.id).select("id").single()
    : await db.from("push_subscriptions").insert(values).select("id").single();
  if (write.error || !write.data) return json({ error: "Could not save admin subscription" }, 500);
  return json({ registered: true, subscriptionId: write.data.id });
});
