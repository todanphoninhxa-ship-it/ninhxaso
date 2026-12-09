// NINH XA SO V1 - Citizen push unsubscribe
// Device token is the ownership proof; only its hash is stored in the database.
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

  let body: { deviceToken?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const token = typeof body.deviceToken === "string" ? body.deviceToken.trim() : "";
  if (!/^[a-f0-9]{64}$/i.test(token)) return json({ error: "Invalid device token" }, 400);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { error } = await db.from("push_subscriptions")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("audience", "citizen")
    .eq("device_token_hash", hash);
  if (error) return json({ error: "Could not unsubscribe this device" }, 500);
  return json({ success: true });
});
