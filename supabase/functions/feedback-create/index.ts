// NINH XA SO V1 - Public feedback submission with optional push-device binding
// Deploy only after migrations are reviewed/applied in staging.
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
    p_action: "feedback_create",
    p_limit: 5,
    p_window_seconds: 600,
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
  if (!url || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > 16384) return json({ error: "Request body too large" }, 413);

  let body: { type?: string; author?: string; content?: string; deviceToken?: string; requestId?: string };
  try {
    const raw = await req.text();
    if (raw.length > 16384) return json({ error: "Request body too large" }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request body" }, 400);

  const type = typeof body.type === "string" ? body.type.trim() : "";
  const author = typeof body.author === "string" ? body.author.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const deviceToken = typeof body.deviceToken === "string" ? body.deviceToken.trim() : "";
  const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";

  if (type.length < 2 || type.length > 100) return json({ error: "Loại phản ánh không hợp lệ" }, 400);
  if (author.length > 120) return json({ error: "Tên hiển thị quá dài" }, 400);
  if (content.length < 5 || content.length > 2000) return json({ error: "Nội dung phải từ 5 đến 2.000 ký tự" }, 400);
  if (deviceToken && !/^[a-f0-9]{64}$/i.test(deviceToken)) return json({ error: "Mã thiết bị không hợp lệ" }, 400);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return json({ error: "Mã yêu cầu không hợp lệ" }, 400);
  }

  let tokenHash: string | null = null;
  if (deviceToken) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(deviceToken));
    tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    if (!(await checkRateLimit(db, req))) return json({ error: "Quá nhiều yêu cầu. Vui lòng thử lại sau." }, 429);
  } catch { return json({ error: "Rate limit service unavailable" }, 503); }
  const { data: feedbackId, error } = await db.rpc("nx_create_feedback_with_push_link", {
    p_type: type,
    p_author: author || null,
    p_content: content,
    p_device_token_hash: tokenHash,
    p_request_id: requestId,
  });
  if (error?.code === "22023") return json({ error: "Mã yêu cầu đã được dùng cho nội dung khác. Vui lòng gửi lại." }, 409);
  if (error || !feedbackId) return json({ error: "Không gửi được phản ánh. Vui lòng thử lại." }, 500);
  return json({ success: true, feedbackId });
});
