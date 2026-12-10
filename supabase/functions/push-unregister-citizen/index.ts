// NINH XA SO V1 - Citizen push unsubscribe
// Device token is the ownership proof; only its hash is stored in the database.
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
  const salt = Deno.env.get("NX_RATE_LIMIT_SALT") || "";
  if (!ip || salt.length < 32) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip));
  const ipHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const client = db as { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
  const { data, error } = await client.rpc("nx_check_push_rate_limit", {
    p_ip_hash: ipHash, p_action: "citizen_unregister", p_limit: 10, p_window_seconds: 3600,
  });
  if (error) throw new Error("Rate limit service unavailable");
  return data === true;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (req.headers.get("origin") !== allowedOrigin) return json({ error: "Origin not allowed" }, 403);

  let body: { deviceToken?: string };
  try { const raw = await req.text(); if (raw.length > 4096) return json({ error: "Request body too large" }, 413); body = JSON.parse(raw); } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request body" }, 400);
  const token = typeof body.deviceToken === "string" ? body.deviceToken.trim() : "";
  if (!/^[a-f0-9]{64}$/i.test(token)) return json({ error: "Invalid device token" }, 400);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    if (!(await checkRateLimit(db, req))) return json({ error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." }, 429);
  } catch { return json({ error: "Rate limit service unavailable" }, 503); }

  const { error } = await db.from("push_subscriptions")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("audience", "citizen")
    .eq("device_token_hash", hash);
  if (error) return json({ error: "Could not unsubscribe this device" }, 500);
  return json({ success: true });
});
