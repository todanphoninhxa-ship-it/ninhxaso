// NINH XA SO V1 - Public feedback submission with private optional image attachments
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = Deno.env.get("NX_ALLOWED_ORIGIN") || "https://ninhxaso-staging.vercel.app";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const MAX_REQUEST_BYTES = 4_200_000;
const MAX_COMPRESSED_IMAGE_BYTES = 900 * 1024;
const MAX_IMAGES = 3;

function getTrustedClientIp(req: Request): string | null {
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
    p_ip_hash: ipHash, p_action: "feedback_create", p_limit: 5, p_window_seconds: 600,
  });
  if (error) throw new Error("Rate limit service unavailable");
  return data === true;
}

function decodeImage(base64: string, mime: string): Uint8Array | null {
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime) ||
      base64.length > 1_300_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  try {
    const binary = atob(base64);
    if (binary.length < 12 || binary.length > MAX_COMPRESSED_IMAGE_BYTES) return null;
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const jpeg = mime === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png = mime === "image/png" && bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
    const webp = mime === "image/webp" && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
    return jpeg || png || webp ? bytes : null;
  } catch { return null; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (req.headers.get("origin") !== allowedOrigin) return json({ error: "Origin not allowed" }, 403);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_REQUEST_BYTES) return json({ error: "Ảnh sau nén vượt giới hạn tải lên. Vui lòng chọn ít ảnh hơn." }, 413);

  let body: { type?: string; author?: string; content?: string; location?: string; deviceToken?: string; requestId?: string; images?: Array<{ base64?: string; mimeType?: string }> };
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_REQUEST_BYTES) return json({ error: "Ảnh sau nén vượt giới hạn tải lên. Vui lòng chọn ít ảnh hơn." }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request body" }, 400);

  const type = typeof body.type === "string" ? body.type.trim() : "";
  const author = typeof body.author === "string" ? body.author.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const location = typeof body.location === "string" ? body.location.trim() : "";
  const deviceToken = typeof body.deviceToken === "string" ? body.deviceToken.trim() : "";
  const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
  const submittedImages = Array.isArray(body.images) ? body.images : [];
  if (submittedImages.length > MAX_IMAGES) return json({ error: "Mỗi phản ánh chỉ được đính kèm tối đa 3 ảnh." }, 400);
  const images: Array<{ bytes: Uint8Array; mimeType: string }> = [];
  for (const item of submittedImages) {
    if (!item || typeof item.base64 !== "string" || typeof item.mimeType !== "string") return json({ error: "Thông tin ảnh đính kèm không hợp lệ." }, 400);
    const bytes = decodeImage(item.base64, item.mimeType);
    if (!bytes) return json({ error: "Ảnh sau nén không hợp lệ hoặc vượt quá giới hạn cho phép." }, 400);
    images.push({ bytes, mimeType: item.mimeType });
  }

  const allowedTypes = new Set([
    "Phản ánh sự cố", "Góp ý cộng đồng", "Vệ sinh môi trường", "An ninh trật tự",
    "Hạ tầng, điện, nước, đường giao thông", "Khác",
    "Tài chính · Khoản thu", "Tài chính · Khoản chi", "Tài chính · Miễn giảm",
    "Tài chính · Công khai báo cáo", "Tài chính · Số dư quỹ", "Tài chính · Chứng từ",
    "Tài chính · Khác",
  ]);
  if (!allowedTypes.has(type)) return json({ error: "Loại phản ánh không hợp lệ" }, 400);
  if (author.length > 120) return json({ error: "Tên hiển thị quá dài" }, 400);
  if (content.length < 5 || content.length > 2000) return json({ error: "Nội dung phải từ 5 đến 2.000 ký tự" }, 400);
  if (location.length > 250) return json({ error: "Địa điểm không được quá 250 ký tự" }, 400);
  if (deviceToken && !/^[a-f0-9]{64}$/i.test(deviceToken)) return json({ error: "Mã thiết bị không hợp lệ" }, 400);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return json({ error: "Mã yêu cầu không hợp lệ" }, 400);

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
    p_type: type, p_author: author || null, p_content: content,
    p_device_token_hash: tokenHash, p_request_id: requestId,
  });
  if (error?.code === "22023") return json({ error: "Mã yêu cầu đã được dùng cho nội dung khác. Vui lòng gửi lại." }, 409);
  if (error || !feedbackId) return json({ error: "Không gửi được phản ánh. Vui lòng thử lại." }, 500);

  // Derive a stable, unguessable access code from the server-only service key and
  // idempotency tuple. A retry of the same submission receives the same code.
  const tokenKey = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(serviceKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const tokenBytes = await crypto.subtle.sign(
    "HMAC", tokenKey, new TextEncoder().encode("nx-feedback-access-v1:" + requestId + ":" + feedbackId),
  );
  const accessCode = Array.from(new Uint8Array(tokenBytes).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  const accessDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(accessCode));
  const accessHash = Array.from(new Uint8Array(accessDigest), (b) => b.toString(16).padStart(2, "0")).join("");
  const { error: tokenError } = await db.from("feedback_access_tokens").upsert(
    { feedback_id: feedbackId, token_hash: accessHash },
    { onConflict: "feedback_id", ignoreDuplicates: true },
  );
  if (tokenError) {
    console.error("Could not persist feedback access credential:", tokenError.message);
    return json({ error: "Đã tiếp nhận yêu cầu nhưng chưa tạo được mã tra cứu. Anh/chị vui lòng gửi lại đúng nội dung sau ít phút." }, 503);
  }

  const imagePaths: string[] = [];
  let imageUploadError = false;
  for (let index = 0; index < images.length; index++) {
    const item = images[index];
    const extension = item.mimeType === "image/jpeg" ? "jpg" : item.mimeType === "image/png" ? "png" : "webp";
    const imagePath = feedbackId + "/attachment-" + (index + 1) + "." + extension;
    const { error: uploadError } = await db.storage.from("feedback-attachments").upload(imagePath, item.bytes, {
      contentType: item.mimeType, upsert: false,
    });
    if (uploadError) { imageUploadError = true; break; }
    imagePaths.push(imagePath);
  }
  if (imageUploadError) {
    if (imagePaths.length) await db.storage.from("feedback-attachments").remove(imagePaths);
    imagePaths.length = 0;
  } else if (imagePaths.length) {
    const { error: updateError } = await db.from("feedbacks").update({
      image_paths: imagePaths, image_path: imagePaths[0],
    }).eq("id", feedbackId);
    if (updateError) {
      await db.storage.from("feedback-attachments").remove(imagePaths);
      imagePaths.length = 0;
      imageUploadError = true;
    }
  }
  if (location) {
    const { error: locationError } = await db.from("feedbacks").update({ location }).eq("id", feedbackId);
    if (locationError) return json({ success: true, feedbackId, accessCode, imageUploadedCount: imagePaths.length, warning: "Đã nhận phản ánh nhưng chưa lưu được địa điểm." });
  }
  return json({
    success: true, feedbackId, accessCode, imageUploadedCount: imagePaths.length,
    imageUploadWarning: imageUploadError,
  });
});
