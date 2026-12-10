// NINH XA SO V1 - Citizen push subscription registration
// Deploy after the schema migration has been reviewed and applied in staging.
import { createClient } from "npm:@supabase/supabase-js@2";

// Set NX_ALLOWED_ORIGIN to the exact deployed app origin in each environment.
const allowedOrigin = Deno.env.get("NX_ALLOWED_ORIGIN") || "https://todanphoninhxa-ship-it.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

function getTrustedClientIp(req: Request): string | null {
  // Supabase documents the original client IP as the first X-Forwarded-For entry.
  // Fail closed if the gateway does not provide it; do not trust caller-supplied fallbacks.
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const candidate = forwarded.split(",", 1)[0]?.trim() || "";
  if (!candidate || candidate.length > 64 || /[\s,]/.test(candidate)) return null;
  return candidate;
}

async function checkRateLimit(db: unknown, req: Request): Promise<boolean> {
  const ip = getTrustedClientIp(req);
  if (!ip) return false;
  const salt = Deno.env.get("NX_RATE_LIMIT_SALT") || "";
  if (salt.length < 32) throw new Error("Rate limit salt is not configured");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip));
  const ipHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const client = db as { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
  const { data, error } = await client.rpc("nx_check_push_rate_limit", {
    p_ip_hash: ipHash,
    p_action: "citizen_register",
    p_limit: 6,
    p_window_seconds: 3600,
  });
  if (error) throw new Error("Rate limit service unavailable");
  return data === true;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (req.headers.get("origin") !== allowedOrigin) return json({ error: "Origin not allowed" }, 403);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const expectedPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  if (!url || !serviceKey || !expectedPublicKey) return json({ error: "Push registration is not configured" }, 503);

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > 16384) return json({ error: "Request body too large" }, 413);

  let body: { applicationServerKey?: string; subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } };
  try {
    const raw = await req.text();
    if (raw.length > 16384) return json({ error: "Request body too large" }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request body" }, 400);
  const suppliedApplicationKey = typeof body.applicationServerKey === "string"
    ? body.applicationServerKey.replace(/=+$/g, "") : "";
  const configuredApplicationKey = expectedPublicKey.replace(/=+$/g, "");
  if (!suppliedApplicationKey || suppliedApplicationKey !== configuredApplicationKey) {
    return json({ error: "Application server key does not match this project" }, 400);
  }
  const sub = body.subscription;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: "Invalid subscription" }, 400);

  let endpoint: URL;
  try { endpoint = new URL(sub.endpoint); } catch { return json({ error: "Invalid endpoint" }, 400); }
  const host = endpoint.hostname.toLowerCase();
  const allowedPushHost = host === "fcm.googleapis.com"
    || host === "web.push.apple.com"
    || host === "updates.push.services.mozilla.com"
    || host.endsWith(".push.services.mozilla.com")
    || host.endsWith(".notify.windows.com");
  if (!allowedPushHost) return json({ error: "Unsupported push service endpoint" }, 400);
  if (endpoint.port || endpoint.username || endpoint.password) return json({ error: "Invalid push service URL" }, 400);
  if (endpoint.protocol !== "https:" || endpoint.hostname.length > 253 ||
      sub.endpoint.length > 2048 || sub.keys.p256dh.length < 20 || sub.keys.p256dh.length > 256 ||
      sub.keys.auth.length < 10 || sub.keys.auth.length > 128) {
    return json({ error: "Subscription fields are invalid" }, 400);
  }

  // The browser sends PushSubscriptionOptions.applicationServerKey as a client assertion.
  // This comparison catches configuration mismatches but is not cryptographic proof that
  // the endpoint is bound to this key; the push service validates VAPID during actual send.

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
  try {
    if (!(await checkRateLimit(supabase, req))) return json({ error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." }, 429);
  } catch { return json({ error: "Rate limit service unavailable" }, 503); }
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
