// NINH XA SO V1 - private document attachments for public feedback.
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = Deno.env.get("NX_ALLOWED_ORIGIN") || "https://todanphoninhxa-ship-it.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const ADMIN_UID = "2f555bd7-d87e-4f02-9ac4-553745e5ba3b";
const MAX_BYTES = 10 * 1024 * 1024;
const encoder = new TextEncoder();
const ALLOWED: Record<string, { ext: string; mime: string }> = {
  pdf: { ext: "pdf", mime: "application/pdf" },
  docx: { ext: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  xlsx: { ext: "xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
};
function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(value: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}
function getIp(req: Request): string | null {
  const raw = req.headers.get("x-forwarded-for") || "";
  const ip = raw.split(",", 1)[0]?.trim() || "";
  return ip && ip.length <= 64 && !/[\s,]/.test(ip) ? ip : null;
}
async function checkLimit(db: any, req: Request, action: string, limit: number): Promise<boolean> {
  const ip = getIp(req);
  const salt = Deno.env.get("NX_RATE_LIMIT_SALT") || "";
  if (!ip || salt.length < 32) throw new Error("Rate limit is not configured");
  const key = await crypto.subtle.importKey("raw", encoder.encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const ipHash = hex(await crypto.subtle.sign("HMAC", key, encoder.encode(ip)));
  const { data, error } = await db.rpc("nx_check_feedback_rate_limit", {
    p_ip_hash: ipHash, p_action: action, p_limit: limit, p_window_seconds: 600,
  });
  if (error) throw new Error("Rate limit service unavailable");
  return data === true;
}
async function verifyAdmin(db: any, req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  return !error && data?.user?.id === ADMIN_UID ? data.user : null;
}
async function getCitizenFeedback(db: any, accessCode: string) {
  if (!/^[0-9a-f]{32}$/.test(accessCode)) return null;
  const tokenHash = await sha256(accessCode);
  const { data } = await db.from("feedback_access_tokens").select("feedback_id")
    .eq("token_hash", tokenHash).is("revoked_at", null).maybeSingle();
  if (!data) return null;
  const { data: feedback } = await db.from("feedbacks").select("id,status,archive_status,citizen_withdrawn_at,image_paths,image_path")
    .eq("id", data.feedback_id).maybeSingle();
  return feedback || null;
}
function cleanName(value: unknown): string {
  if (typeof value !== "string") return "tai-lieu";
  const name = value.normalize("NFKC").replace(/[\\/\\\\\u0000-\u001f\u007f]/g, "_").replace(/[^\p{L}\p{N}._() -]/gu, "_").trim().slice(0, 120);
  return name || "tai-lieu";
}
function signatureOk(bytes: Uint8Array, ext: string): boolean {
  if (ext === "pdf") return bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  if (ext !== "docx" && ext !== "xlsx") return false;
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return false;
  const entries = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const names = new Set<string>();
  for (let i = 0; i < entries && offset + 46 <= bytes.length; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) return false;
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    if (offset + 46 + nameLength + extraLength + commentLength > bytes.length) return false;
    names.add(new TextDecoder().decode(bytes.slice(offset + 46, offset + 46 + nameLength)));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (!names.has("[Content_Types].xml")) return false;
  return ext === "docx" ? names.has("word/document.xml") : names.has("xl/workbook.xml");
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (req.headers.get("origin") !== allowedOrigin) return json({ error: "Origin not allowed" }, 403);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);
  let body: any;
  try {
    const raw = await req.text();
    if (encoder.encode(raw).byteLength > 20_000) return json({ error: "Request too large" }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.action !== "string") {
    return json({ error: "Invalid request body" }, 400);
  }
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const action = body.action;

  if (action === "admin_list") {
    const admin = await verifyAdmin(db, req);
    if (!admin) return json({ error: "Không có quyền quản trị." }, 403);
    const { data: staleRows, error: staleError } = await db.from("feedback_attachments")
      .select("id,storage_path").eq("status", "pending")
      .lt("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).limit(500);
    if (staleError) return json({ error: "Không kiểm tra được các lượt tải lên dở dang." }, 500);
    if (staleRows?.length) {
      const { error: cleanupError } = await db.storage.from("feedback-attachments")
        .remove(staleRows.map((item: any) => item.storage_path));
      if (cleanupError) return json({ error: "Không dọn được tệp tải lên dở dang; vui lòng thử lại." }, 500);
      const { error: deleteError } = await db.from("feedback_attachments")
        .delete().in("id", staleRows.map((item: any) => item.id));
      if (deleteError) return json({ error: "Không dọn được hồ sơ tải lên dở dang." }, 500);
    }
    const { data, error } = await db.from("feedback_attachments")
      .select("id,feedback_id,original_name,mime_type,size_bytes,status,created_at")
      .order("created_at", { ascending: false }).limit(1000);
    if (error) return json({ error: "Không tải được danh sách tài liệu đính kèm." }, 500);
    return json({ success: true, attachments: data || [] });
  }

  if (action === "admin_url") {
    const admin = await verifyAdmin(db, req);
    if (!admin) return json({ error: "Không có quyền quản trị." }, 403);
    if (!/^[0-9a-f-]{36}$/i.test(body.attachmentId || "")) return json({ error: "Mã tài liệu không hợp lệ." }, 400);
    const { data: row, error } = await db.from("feedback_attachments").select("id,feedback_id,storage_path,original_name,mime_type,status")
      .eq("id", body.attachmentId).maybeSingle();
    if (error || !row || row.status !== "uploaded") return json({ error: "Không tìm thấy tài liệu đã tải lên." }, 404);
    const { data, error: signError } = await db.storage.from("feedback-attachments")
      .createSignedUrl(row.storage_path, 300, { download: row.original_name });
    if (signError || !data?.signedUrl) return json({ error: "Không tạo được liên kết tài liệu." }, 500);
    return json({ success: true, url: data.signedUrl, name: row.original_name, mimeType: row.mime_type });
  }

  if (!["prepare", "finalize", "cancel"].includes(action)) return json({ error: "Thao tác không hợp lệ." }, 400);
  try {
    // Count every citizen attempt before checking the secret access code to limit brute-force attempts.
    if (!(await checkLimit(db, req, "access", 20))) return json({ error: "Quá nhiều lần thử. Vui lòng thử lại sau." }, 429);
  } catch { return json({ error: "Dịch vụ bảo vệ tải lên chưa sẵn sàng." }, 503); }
  const accessCode = typeof body.accessCode === "string" ? body.accessCode.trim().toLowerCase() : "";
  const feedback = await getCitizenFeedback(db, accessCode);
  if (!feedback) return json({ error: "Mã truy cập không đúng hoặc đã hết hiệu lực." }, 401);
  if (feedback.archive_status !== "Đang quản lý" || feedback.citizen_withdrawn_at) {
    return json({ error: "Phản ánh đã được lưu trữ hoặc thu hồi, không thể thêm tài liệu." }, 409);
  }

  if (action === "prepare") {
    const name = cleanName(body.name);
    const ext = name.toLowerCase().split(".").pop() || "";
    const spec = ALLOWED[ext];
    const size = Number(body.size);
    if (!spec || body.mimeType !== spec.mime) return json({ error: "Chỉ nhận PDF, DOCX và XLSX dưới đúng định dạng tệp." }, 400);
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES) return json({ error: "Mỗi tài liệu không được vượt quá 10 MB." }, 400);
    const { data: stale, error: staleError } = await db.from("feedback_attachments")
      .select("id,storage_path").eq("feedback_id", feedback.id).eq("status", "pending")
      .lt("created_at", new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());
    if (staleError) return json({ error: "Không kiểm tra được các lượt tải lên trước." }, 500);
    if (stale?.length) {
      await db.storage.from("feedback-attachments").remove(stale.map((item: any) => item.storage_path));
      await db.from("feedback_attachments").delete().in("id", stale.map((item: any) => item.id));
    }
    const { data: existing, error: listError } = await db.from("feedback_attachments").select("id,status")
      .eq("feedback_id", feedback.id);
    if (listError) return json({ error: "Không kiểm tra được số lượng tài liệu." }, 500);
    const images = Array.isArray(feedback.image_paths) ? feedback.image_paths : (feedback.image_path ? [feedback.image_path] : []);
    if (images.length + (existing || []).length >= 5) return json({ error: "Mỗi phản ánh chỉ được đính kèm tối đa 5 tệp." }, 400);
    const attachmentId = crypto.randomUUID();
    const path = feedback.id + "/document-" + attachmentId + "." + spec.ext;
    const { data: signed, error: signedError } = await db.storage.from("feedback-attachments").createSignedUploadUrl(path, { upsert: false });
    if (signedError || !signed?.token) return json({ error: "Không tạo được quyền tải tài liệu lên." }, 500);
    const { error: insertError } = await db.from("feedback_attachments").insert({
      id: attachmentId, feedback_id: feedback.id, storage_path: path,
      original_name: name, mime_type: spec.mime, size_bytes: size, status: "pending",
    });
    if (insertError) {
      await db.storage.from("feedback-attachments").remove([path]);
      return json({ error: "Không tạo được hồ sơ tài liệu đính kèm." }, 500);
    }
    return json({ success: true, attachmentId, path, token: signed.token });
  }

  if (action === "cancel") {
    if (!/^[0-9a-f-]{36}$/i.test(body.attachmentId || "")) return json({ error: "Mã tài liệu không hợp lệ." }, 400);
    const { data: row } = await db.from("feedback_attachments").select("id,storage_path,status")
      .eq("id", body.attachmentId).eq("feedback_id", feedback.id).maybeSingle();
    if (!row) return json({ success: true });
    if (row.status === "uploaded") return json({ error: "Tài liệu đã tải lên; không thể hủy bằng thao tác này." }, 409);
    await db.storage.from("feedback-attachments").remove([row.storage_path]);
    const { error } = await db.from("feedback_attachments").delete().eq("id", row.id).eq("status", "pending");
    if (error) return json({ error: "Không dọn được hồ sơ tải lên chưa hoàn tất." }, 500);
    return json({ success: true });
  }

  if (action === "finalize") {
    if (!/^[0-9a-f-]{36}$/i.test(body.attachmentId || "")) return json({ error: "Mã tài liệu không hợp lệ." }, 400);
    const { data: row, error } = await db.from("feedback_attachments").select("*")
      .eq("id", body.attachmentId).eq("feedback_id", feedback.id).maybeSingle();
    if (error || !row) return json({ error: "Không tìm thấy hồ sơ tài liệu." }, 404);
    if (row.status === "uploaded") return json({ success: true });
    const { data: blob, error: downloadError } = await db.storage.from("feedback-attachments").download(row.storage_path);
    if (downloadError || !blob) return json({ error: "Tài liệu chưa tải lên đầy đủ." }, 409);
    if (blob.size !== Number(row.size_bytes) || blob.size > MAX_BYTES) {
      await db.storage.from("feedback-attachments").remove([row.storage_path]);
      return json({ error: "Dung lượng tài liệu thực tế không khớp thông tin đã khai báo." }, 400);
    }
    const fileBytes = new Uint8Array(await blob.arrayBuffer());
    const ext = row.original_name.toLowerCase().split(".").pop() || "";
    if (!signatureOk(fileBytes, ext)) {
      await db.storage.from("feedback-attachments").remove([row.storage_path]);
      return json({ error: "Nội dung tệp không đúng định dạng đã khai báo." }, 400);
    }
    const { error: updateError } = await db.from("feedback_attachments").update({
      status: "uploaded", uploaded_at: new Date().toISOString(),
    }).eq("id", row.id).eq("status", "pending");
    if (updateError) return json({ error: "Không xác nhận được tài liệu đã tải lên." }, 500);
    return json({ success: true });
  }
  return json({ error: "Thao tác không hợp lệ." }, 400);
});
