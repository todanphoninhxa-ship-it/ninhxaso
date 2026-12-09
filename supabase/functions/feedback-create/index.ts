// NINH XA SO V1 - Public feedback submission with optional push-device binding
// Deploy only after migrations are reviewed/applied in staging.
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
  if (!url || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);

  let body: { type?: string; author?: string; content?: string; deviceToken?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

  const type = typeof body.type === "string" ? body.type.trim() : "";
  const author = typeof body.author === "string" ? body.author.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const deviceToken = typeof body.deviceToken === "string" ? body.deviceToken.trim() : "";

  if (type.length < 2 || type.length > 100) return json({ error: "Loại phản ánh không hợp lệ" }, 400);
  if (author.length > 120) return json({ error: "Tên hiển thị quá dài" }, 400);
  if (content.length < 5 || content.length > 2000) return json({ error: "Nội dung phải từ 5 đến 2.000 ký tự" }, 400);
  if (deviceToken && !/^[a-f0-9]{64}$/i.test(deviceToken)) return json({ error: "Mã thiết bị không hợp lệ" }, 400);

  let tokenHash: string | null = null;
  if (deviceToken) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(deviceToken));
    tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: feedbackId, error } = await db.rpc("nx_create_feedback_with_push_link", {
    p_type: type,
    p_author: author || null,
    p_content: content,
    p_device_token_hash: tokenHash,
  });
  if (error || !feedbackId) return json({ error: "Không gửi được phản ánh. Vui lòng thử lại." }, 500);
  return json({ success: true, feedbackId });
});
