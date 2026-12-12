import { createClient } from "npm:@supabase/supabase-js@2";
import { removeFeedbackAttachmentObjects } from "./attachment-cleanup.ts";

const allowedOrigin = Deno.env.get("NX_ALLOWED_ORIGIN") || "https://ninhxaso-staging.vercel.app";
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
const PROCESSING = ["Chờ xử lý", "Đang xử lý", "Đã xử lý"];
const encoder = new TextEncoder();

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
function validText(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}
function snapshot(row: any) {
  return { type: row.type, author: row.author, content: row.content, location: row.location };
}
async function recordEvent(db: any, feedbackId: string, eventType: string, actorType: string, actorUserId: string | null, reason: string | null, details: Record<string, unknown> = {}) {
  const { error } = await db.from("feedback_events").insert({
    feedback_id: feedbackId, event_type: eventType, actor_type: actorType,
    actor_user_id: actorUserId, reason, details,
  });
  if (error) throw new Error("Không ghi được lịch sử thao tác.");
}
async function recordAdminAudit(
  db: any, actor: any, action: string, feedbackId: string,
  beforeData: Record<string, unknown> | null, afterData: Record<string, unknown> | null,
  reason: string | null = null, result = "success",
) {
  const { error } = await db.from("audit_logs").insert({
    id: crypto.randomUUID(), actor_user_id: actor.id, actor_email: actor.email ?? null,
    action, detail: "Phản ánh #" + feedbackId, module: "feedbacks",
    entity_type: "feedback", entity_id: feedbackId,
    before_data: beforeData, after_data: afterData, reason,
    result, source: "web", created_at: new Date().toISOString(),
  });
  if (error) throw new Error("Không ghi được nhật ký kiểm toán trung tâm; thao tác chưa được xác nhận hoàn tất.");
}
async function getFeedback(db: any, id: string) {
  const { data, error } = await db.from("feedbacks").select("*").eq("id", id).maybeSingle();
  if (error || !data) throw new Error("Không tìm thấy phản ánh.");
  return data;
}
async function verifyAdmin(db: any, req: Request) {
  const header = req.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user || data.user.id !== ADMIN_UID) return null;
  return data.user;
}

async function runAttachmentCleanup(db: any, admin: any, jobId: string) {
  const { data: claim, error: claimError } = await db.rpc("nx_claim_feedback_attachment_cleanup", {
    p_job_id: jobId, p_actor_user_id: admin.id,
  });
  if (claimError) throw new Error("Không nhận được tác vụ dọn tệp: " + claimError.message);
  if (!claim?.success) return {
    success: false, cleanupPending: true, status: claim?.status || 409,
    attempts: 0, removed: 0, alreadyMissing: 0,
    error: claim?.error || "Tác vụ dọn tệp chưa thể nhận.",
  };

  let cleanupError: string | null = null;
  let cleanupResult = { removed: 0, alreadyMissing: 0 };
  try {
    cleanupResult = await removeFeedbackAttachmentObjects(db.storage, claim.feedback_id, claim.attachment_paths);
  } catch (error) {
    cleanupError = error instanceof Error ? error.message : "Storage cleanup failed.";
  }

  const { data: finished, error: finishError } = await db.rpc("nx_finish_feedback_attachment_cleanup", {
    p_job_id: jobId, p_actor_user_id: admin.id, p_actor_email: admin.email ?? null,
    p_lease_token: claim.lease_token, p_success: cleanupError === null, p_error: cleanupError,
  });
  if (finishError) throw new Error("Không ghi được kết quả dọn tệp; tác vụ sẽ được nhận lại sau khi lease hết hạn.");
  if (!finished?.success) throw new Error(finished?.error || "Không xác nhận được kết quả dọn tệp.");

  return {
    success: true, cleanupPending: finished.status !== "completed",
    status: finished.status, attempts: finished.attempts,
    removed: cleanupResult.removed, alreadyMissing: cleanupResult.alreadyMissing,
  };
}
async function validateProposed(values: any) {
  if (!values || typeof values !== "object" || Array.isArray(values)) return null;
  const next: Record<string, string> = {};
  if (values.type !== undefined) {
    if (!validText(values.type, 2, 100)) return null;
    next.type = values.type.trim();
  }
  if (values.author !== undefined) {
    if (typeof values.author !== "string" || values.author.trim().length > 120) return null;
    next.author = values.author.trim() || "Người dân Ninh Xá";
  }
  if (values.content !== undefined) {
    if (!validText(values.content, 5, 2000)) return null;
    next.content = values.content.trim();
  }
  if (values.location !== undefined) {
    if (typeof values.location !== "string" || values.location.trim().length > 250) return null;
    next.location = values.location.trim() || null as unknown as string;
  }
  return Object.keys(next).length ? next : null;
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
    if (encoder.encode(raw).byteLength > 300_000) return json({ error: "Request too large" }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.action !== "string") {
    return json({ error: "Invalid request body" }, 400);
  }
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const action = body.action;

  // Admin actions are authenticated with the existing fixed administrator account.
  const adminActions = new Set(["admin_status", "admin_reply", "admin_archive", "admin_restore", "admin_delete", "admin_review_request", "admin_list_requests", "admin_history", "admin_list_deleted", "admin_retry_attachment_cleanup"]);
  if (adminActions.has(action)) {
    const admin = await verifyAdmin(db, req);
    if (!admin) return json({ error: "Không có quyền quản trị." }, 403);
    const actorId = admin.id as string;
    try {
      if (action === "admin_list_requests") {
        const { data, error } = await db.from("feedback_change_requests")
          .select("id,feedback_id,request_type,proposed_values,reason,status,review_reason,requested_at,reviewed_at")
          .order("requested_at", { ascending: false }).limit(100);
        if (error) throw new Error("Không tải được yêu cầu của người dân.");
        return json({ success: true, requests: data || [] });
      }
      if (action === "admin_list_deleted") {
        const [eventsResult, jobsResult] = await Promise.all([
          db.from("feedback_events")
            .select("feedback_id,event_type,actor_user_id,reason,details,created_at")
            .in("event_type", ["permanently_deleted","permanent_delete_failed","permanent_delete_started"])
            .order("created_at", { ascending: false }).limit(100),
          db.from("feedback_attachment_cleanup_jobs")
            .select("id,feedback_id,status,attempts,last_error,created_at,updated_at,completed_at")
            .order("created_at", { ascending: false }).limit(100),
        ]);
        if (eventsResult.error || jobsResult.error) throw new Error("Không tải được nhật ký xóa và trạng thái dọn tệp.");
        return json({ success: true, events: eventsResult.data || [], cleanupJobs: jobsResult.data || [] });
      }

      if (action === "admin_retry_attachment_cleanup") {
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.cleanupJobId || "")) {
          return json({ error: "Mã tác vụ dọn tệp không hợp lệ." }, 400);
        }
        const result = await runAttachmentCleanup(db, admin, body.cleanupJobId);
        return json({
          success: result.success, cleanupPending: result.cleanupPending === true,
          cleanupStatus: result.status || null, attempts: result.attempts || null,
          removed: result.removed || 0, alreadyMissing: result.alreadyMissing || 0,
          error: result.error || null,
        }, result.success ? 200 : (result.status || 409));
      }

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.feedbackId || "")) {
        return json({ error: "Mã phản ánh không hợp lệ." }, 400);
      }

      if (action === "admin_history") {
        const row = await getFeedback(db, body.feedbackId);
        const [statuses, edits, responses, requests, events] = await Promise.all([
          db.from("feedback_status_history").select("*").eq("feedback_id", row.id).order("created_at"),
          db.from("feedback_content_history").select("*").eq("feedback_id", row.id).order("created_at"),
          db.from("feedback_responses").select("*").eq("feedback_id", row.id).order("created_at"),
          db.from("feedback_change_requests").select("*").eq("feedback_id", row.id).order("requested_at", { ascending: false }),
          db.from("feedback_events").select("*").eq("feedback_id", row.id).order("created_at"),
        ]);
        if ([statuses, edits, responses, requests, events].some(x => x.error)) {
          throw new Error("Không tải đầy đủ được lịch sử phản ánh.");
        }
        await recordAdminAudit(db, admin, "XEM_LICH_SU_PHAN_ANH", row.id,
          null, { history_sections: ["status", "content", "responses", "requests", "events"] });
        return json({
          success: true,
          history: {
            statuses: statuses.data || [], edits: edits.data || [],
            responses: responses.data || [], requests: requests.data || [],
            events: events.data || [],
          },
        });
      }

      const mutationActions = new Set([
        "admin_status", "admin_reply", "admin_archive", "admin_restore",
        "admin_delete", "admin_review_request",
      ]);
      if (!mutationActions.has(action)) return json({ error: "Thao tác không hợp lệ." }, 400);

      let payload: Record<string, unknown>;
      switch (action) {
        case "admin_status":
          if (!PROCESSING.includes(body.status)) return json({ error: "Trạng thái xử lý không hợp lệ." }, 400);
          payload = { status: body.status, reason: typeof body.reason === "string" ? body.reason.trim() : "" };
          break;
        case "admin_reply":
          if (!validText(body.response, 2, 2000)) return json({ error: "Nội dung phản hồi phải từ 2 đến 2.000 ký tự." }, 400);
          payload = { response: body.response.trim() };
          break;
        case "admin_archive":
        case "admin_restore":
          payload = { reason: typeof body.reason === "string" ? body.reason.trim() : "" };
          break;
        case "admin_delete":
          payload = { reason: typeof body.reason === "string" ? body.reason.trim() : "" };
          break;
        case "admin_review_request":
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId || "")
            || !["approve", "reject"].includes(body.decision)
            || !validText(body.reviewReason, 5, 1000)) {
            return json({ error: "Thông tin xét duyệt không hợp lệ." }, 400);
          }
          payload = {
            requestId: body.requestId,
            decision: body.decision,
            reviewReason: body.reviewReason.trim(),
          };
          break;
        default:
          return json({ error: "Thao tác không hợp lệ." }, 400);
      }

      // The RPC commits the feedback mutation, module history, feedback event
      // and central audit row in one PostgreSQL transaction.
      const { data: mutation, error: mutationError } = await db.rpc("nx_admin_feedback_mutation", {
        p_action: action,
        p_feedback_id: body.feedbackId,
        p_actor_user_id: actorId,
        p_actor_email: admin.email ?? null,
        p_payload: payload,
      });
      if (mutationError) {
        // A PostgreSQL error with a SQLSTATE means the RPC transaction rolled back.
        // Record a failed permanent-delete attempt separately; a transport error
        // without a database code is ambiguous and must not be mislabeled.
        if (action === "admin_delete" && mutationError.code) {
          const failureReason = typeof body.reason === "string" ? body.reason.trim() : "";
          try {
            await recordEvent(db, body.feedbackId, "permanent_delete_failed", "admin", actorId,
              failureReason || null, { phase: "database_transaction", rolledBack: true });
            await recordAdminAudit(db, admin, "XOA_PHAN_ANH_THAT_BAI", body.feedbackId,
              { deletion_started: false }, { deleted: false, transaction_rolled_back: true },
              failureReason || null, "failure");
          } catch (failureAuditError) {
            console.error("Could not persist permanent-delete failure audit:", failureAuditError);
          }
        }
        throw new Error("Không thực hiện được thao tác nguyên tử trên phản ánh: " + mutationError.message);
      }
      if (!mutation?.success) {
        const status = Number.isInteger(mutation?.status) ? mutation.status : 500;
        return json({ error: mutation?.error || "Không thực hiện được thao tác." }, status);
      }

      if (action === "admin_delete") {
        const paths = Array.isArray(mutation.attachment_paths) ? mutation.attachment_paths : [];
        const { data: job, error: jobError } = await db.from("feedback_attachment_cleanup_jobs")
          .select("id").eq("delete_event_id", mutation.delete_event_id).maybeSingle();

        if (jobError) {
          console.error("Feedback deletion committed but cleanup queue could not be read:", jobError);
          return json({ success: true, attachmentCleanupPending: paths.length > 0, cleanupStatusRecorded: false });
        }
        if (!job && paths.length === 0) {
          const { error: eventUpdateError } = await db.from("feedback_events").update({
            event_type: "permanently_deleted",
            details: { attachmentCount: 0, attachmentCleanupPending: false, attachmentCleanupStatus: "not_required" },
          }).eq("id", mutation.delete_event_id);
          if (eventUpdateError) console.error("Could not record no-attachment deletion status:", eventUpdateError);
          return json({ success: true, attachmentCleanupPending: false, cleanupStatusRecorded: !eventUpdateError });
        }
        if (!job) {
          console.error("Feedback deletion committed but durable attachment cleanup job is missing.");
          await db.from("feedback_events").update({
            event_type: "permanently_deleted",
            details: { attachmentCount: paths.length, attachmentCleanupPending: true, attachmentCleanupStatus: "queue_missing" },
          }).eq("id", mutation.delete_event_id);
          return json({ success: true, attachmentCleanupPending: true, cleanupStatusRecorded: false });
        }
        try {
          const cleanup = await runAttachmentCleanup(db, admin, job.id);
          return json({
            success: true, attachmentCleanupPending: cleanup.cleanupPending === true,
            cleanupStatus: cleanup.status, cleanupAttempts: cleanup.attempts,
            cleanupStatusRecorded: true,
          });
        } catch (cleanupError) {
          console.error("Feedback deletion committed; attachment cleanup remains recoverable:", cleanupError);
          return json({ success: true, attachmentCleanupPending: true, cleanupStatusRecorded: false });
        }
      }

      return json({ success: true, unchanged: mutation.unchanged === true });
    } catch (error) {
      console.error("Admin feedback action failed:", error);
      return json({ error: error instanceof Error ? error.message : "Có lỗi khi xử lý phản ánh." }, 500);
    }
  }

  // Citizen access is always gated by the per-feedback secret code, never by the public UUID.
  const accessCode = typeof body.accessCode === "string" ? body.accessCode.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{32}$/.test(accessCode)) return json({ error: "Mã truy cập không hợp lệ." }, 401);
  const citizenAction = action === "citizen_get" ? "access" :
    action === "citizen_edit" ? "edit" :
    action === "citizen_withdraw" ? "withdraw" :
    action === "citizen_request" ? "request" : "";
  if (!citizenAction) return json({ error: "Thao tác không hợp lệ." }, 400);
  try {
    if (!(await checkLimit(db, req, citizenAction, citizenAction === "access" ? 20 : 10))) {
      return json({ error: "Quá nhiều lần thử. Vui lòng thử lại sau 10 phút." }, 429);
    }
  } catch {
    return json({ error: "Dịch vụ bảo vệ truy cập chưa sẵn sàng." }, 503);
  }
  const tokenHash = await sha256(accessCode);
  const { data: tokenRow, error: tokenError } = await db.from("feedback_access_tokens")
    .select("feedback_id").eq("token_hash", tokenHash).is("revoked_at", null).maybeSingle();
  if (tokenError || !tokenRow) return json({ error: "Mã truy cập không đúng hoặc đã hết hiệu lực." }, 401);

  try {
    const row = await getFeedback(db, tokenRow.feedback_id);
    if (action === "citizen_get") {
      const [responses, statuses, edits, requests] = await Promise.all([
        db.from("feedback_responses").select("response,cycle_no,created_at").eq("feedback_id", row.id).order("created_at"),
        db.from("feedback_status_history").select("old_status,new_status,old_archive_status,new_archive_status,reason,actor_type,created_at").eq("feedback_id", row.id).order("created_at"),
        db.from("feedback_content_history").select("action,old_values,new_values,reason,created_at").eq("feedback_id", row.id).order("created_at"),
        db.from("feedback_change_requests").select("id,request_type,proposed_values,reason,status,review_reason,requested_at,reviewed_at").eq("feedback_id", row.id).order("requested_at", { ascending: false }),
      ]);
      const attachments = Array.isArray(row.image_paths) && row.image_paths.length ? row.image_paths : (row.image_path ? [row.image_path] : []);
      const signed = await Promise.all(attachments.map((path: string) => db.storage.from("feedback-attachments").createSignedUrl(path, 300)));
      return json({
        success: true,
        feedback: {
          id: row.id, type: row.type, author: row.author, content: row.content,
          status: row.status, admin_reply: row.admin_reply, created_at: row.created_at,
          location: row.location, archive_status: row.archive_status,
          citizen_withdrawn_at: row.citizen_withdrawn_at,
          resolution_cycle: row.resolution_cycle,
          attachments: signed.filter((x: any) => x.data?.signedUrl).map((x: any) => x.data.signedUrl),
        },
        responses: responses.data || [], statusHistory: statuses.data || [],
        contentHistory: edits.data || [], requests: requests.data || [],
      });
    }

    if (row.archive_status !== "Đang quản lý") return json({ error: "Phản ánh đã được lưu trữ; vui lòng liên hệ Ban điều hành." }, 409);
    if (row.citizen_withdrawn_at) return json({ error: "Phản ánh này đã được thu hồi." }, 409);

    if (action === "citizen_edit") {
      if (row.status !== "Chờ xử lý") return json({ error: "Phản ánh đã bắt đầu được xử lý. Anh/chị hãy gửi yêu cầu đính chính." }, 409);
      const proposed = await validateProposed(body.values);
      if (!proposed) return json({ error: "Nội dung chỉnh sửa không hợp lệ." }, 400);
      const oldValues = snapshot(row);
      const newValues = { ...oldValues, ...proposed };
      const { data: changed, error } = await db.from("feedbacks").update(proposed)
        .eq("id", row.id).eq("status", "Chờ xử lý").eq("archive_status", "Đang quản lý")
        .is("citizen_withdrawn_at", null).select("id").maybeSingle();
      if (error) throw new Error("Không lưu được nội dung chỉnh sửa.");
      if (!changed) return json({ error: "Phản ánh vừa được chuyển trạng thái. Vui lòng tra cứu lại." }, 409);
      const { error: historyError } = await db.from("feedback_content_history").insert({
        feedback_id: row.id, action: "citizen_edit", actor_type: "citizen",
        old_values: oldValues, new_values: newValues, reason: "Người gửi tự chỉnh sửa khi phản ánh chưa được xử lý",
      });
      if (historyError) throw new Error("Đã cập nhật nhưng chưa ghi được lịch sử chỉnh sửa.");
      await recordEvent(db, row.id, "citizen_edited", "citizen", null, null);
      return json({ success: true });
    }

    if (action === "citizen_withdraw") {
      if (row.status !== "Chờ xử lý") return json({ error: "Phản ánh đã bắt đầu được xử lý. Anh/chị hãy gửi yêu cầu thu hồi." }, 409);
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 5 || reason.length > 1000) return json({ error: "Lý do thu hồi phải từ 5 đến 1.000 ký tự." }, 400);
      const now = new Date().toISOString();
      const { data: changed, error } = await db.from("feedbacks").update({
        citizen_withdrawn_at: now, citizen_withdrawal_reason: reason,
      }).eq("id", row.id).eq("status", "Chờ xử lý").eq("archive_status", "Đang quản lý")
        .is("citizen_withdrawn_at", null).select("id").maybeSingle();
      if (error) throw new Error("Không thu hồi được phản ánh.");
      if (!changed) return json({ error: "Phản ánh vừa được chuyển trạng thái. Vui lòng tra cứu lại." }, 409);
      const { error: historyError } = await db.from("feedback_status_history").insert({
        feedback_id: row.id, old_status: row.status, new_status: row.status,
        old_archive_status: row.archive_status, new_archive_status: row.archive_status,
        actor_type: "citizen", reason,
      });
      if (historyError) throw new Error("Đã thu hồi nhưng chưa ghi được lịch sử.");
      await recordEvent(db, row.id, "citizen_withdrawn", "citizen", null, reason);
      return json({ success: true });
    }

    if (action === "citizen_request") {
      if (row.status === "Chờ xử lý") return json({ error: "Khi phản ánh chưa được xử lý, anh/chị có thể chỉnh sửa hoặc thu hồi trực tiếp." }, 409);
      const requestType = body.requestType;
      if (!["correction", "withdrawal"].includes(requestType)) return json({ error: "Loại yêu cầu không hợp lệ." }, 400);
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 5 || reason.length > 1000) return json({ error: "Lý do phải từ 5 đến 1.000 ký tự." }, 400);
      let proposed: Record<string, string> | null = null;
      if (requestType === "correction") {
        proposed = await validateProposed(body.values);
        if (!proposed) return json({ error: "Thông tin đính chính không hợp lệ." }, 400);
      }
      const { data: pending } = await db.from("feedback_change_requests").select("id")
        .eq("feedback_id", row.id).eq("status", "Chờ xem xét").limit(1);
      if (pending?.length) return json({ error: "Đã có một yêu cầu đang chờ Ban điều hành xem xét." }, 409);
      const { data: request, error } = await db.from("feedback_change_requests").insert({
        feedback_id: row.id, request_type: requestType, proposed_values: proposed,
        reason, status: "Chờ xem xét",
      }).select("id").single();
      if (error || !request) throw new Error("Không gửi được yêu cầu. Vui lòng thử lại.");
      await recordEvent(db, row.id, "citizen_requested_" + requestType, "citizen", null, reason, { requestId: request.id });
      return json({ success: true, requestId: request.id });
    }
  } catch (error) {
    console.error("Citizen feedback action failed:", error);
    return json({ error: error instanceof Error ? error.message : "Có lỗi khi truy cập phản ánh." }, 500);
  }
  return json({ error: "Thao tác không hợp lệ." }, 400);
});
