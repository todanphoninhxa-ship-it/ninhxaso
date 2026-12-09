// NINH XA SO V1 - Citizen push subscription registration
// Deploy after the schema migration has been reviewed and applied in staging.
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = "https://todanphoninhxa-ship-it.github.io";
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

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const expectedPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  if (!url || !serviceKey || !expectedPublicKey) return json({ error: "Push registration is not configured" }, 503);

  let body: { applicationServerKey?: string; subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } };
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const suppliedApplicationKey = typeof body.applicationServerKey === "string"
    ? body.applicationServerKey.replace(/=+$/g, "") : "";
  const configuredApplicationKey = expectedPublicKey.replace(/=+$/g, "");
  if (!suppliedApplicationKey || suppliedApplicationKey !== configuredApplicationKey) {
    return json({ error: "Subscription was not created with this application's VAPID public key" }, 400);
  }
  const sub = body.subscription;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: "Invalid subscription" }, 400);

  let endpoint: URL;
  try { endpoint = new URL(sub.endpoint); } catch { return json({ error: "Invalid endpoint" }, 400); }
  if (endpoint.protocol !== "https:" || endpoint.hostname.length > 253 ||
      sub.endpoint.length > 2048 || sub.keys.p256dh.length > 256 || sub.keys.auth.length > 128) {
    return json({ error: "Subscription fields are invalid" }, 400);
  }

  // Do not accept a client-chosen VAPID key. Subscription must have been created with
  // the public key configured for this project; browser does not echo it in subscription.
  // The server validates endpoint/key structure and binds the generated device token.

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(tokenBytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");

  const { data: existing, error: lookupError } = await supabase
    .from("push_subscriptions").select("id, audience, p256dh, auth_key").eq("endpoint", sub.endpoint).maybeSingle();
  if (lookupError) return json({ error: "Could not check existing subscription" }, 500);
  if (existing && (existing.audience !== "citizen" ||
      existing.p256dh !== sub.keys.p256dh || existing.auth_key !== sub.keys.auth)) {
    return json({ error: "Subscription already exists with different ownership data" }, 409);
  }

  const values = {
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth_key: sub.keys.auth,
    audience: "citizen",
    admin_user_id: null,
    device_token_hash: tokenHash,
    is_active: true,
    updated_at: new Date().toISOString(),
    last_seen_at: new Date().toISOString(),
  };

  const write = existing
    ? await supabase.from("push_subscriptions").update(values).eq("id", existing.id).select("id").single()
    : await supabase.from("push_subscriptions").insert(values).select("id").single();
  if (write.error || !write.data) return json({ error: "Could not save subscription" }, 500);

  // Plain token is returned once and must be kept only on this device. Store its hash only on server.
  return json({ deviceToken: token, subscriptionId: write.data.id });
});
