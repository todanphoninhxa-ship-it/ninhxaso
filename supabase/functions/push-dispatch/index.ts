// NINH XA SO V1 - Protected Web Push outbox dispatcher
// Deploy only after staging migrations and secrets review.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});

const ADMIN_UID = "96770e00-51d0-494e-91f9-12d2f2dd58fa";
const SUBSCRIPTION_PAGE_SIZE = 500;

async function getActiveSubscriptions(
  supabase: any, // Supabase query builder's chained filter/range type is inferred at each call site.
  audience: "admin" | "citizen",
) {
  const all: Array<{ id: string; endpoint: string; p256dh: string; auth_key: string }> = [];
  let lastId: string | null = null;

  while (true) {
    let query = supabase.from("push_subscriptions")
      .select("id, endpoint, p256dh, auth_key")
      .eq("audience", audience)
      .eq("is_active", true);

    if (audience === "admin") query = query.eq("admin_user_id", ADMIN_UID);

    if (lastId) query = query.gt("id", lastId);

    const { data, error } = await query
      .order("id", { ascending: true })
      .range(0, SUBSCRIPTION_PAGE_SIZE - 1);

    if (error) throw new Error(`Could not load ${audience} subscriptions`);
    const page = data || [];
    all.push(...page);

    if (page.length < SUBSCRIPTION_PAGE_SIZE) break;
    lastId = page[page.length - 1].id;
  }

  return all;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const expectedSecret = Deno.env.get("NX_PUSH_DISPATCH_SECRET") || "";
  const suppliedSecret = req.headers.get("x-nx-push-secret") || "";
  if (expectedSecret.length < 32 || suppliedSecret.length !== expectedSecret.length) {
    return json({ error: "Unauthorized" }, 401);
  }
  const enc = new TextEncoder();
  const a = await crypto.subtle.digest("SHA-256", enc.encode(expectedSecret));
  const b = await crypto.subtle.digest("SHA-256", enc.encode(suppliedSecret));
  const av = new Uint8Array(a), bv = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < av.length; i++) diff |= av[i] ^ bv[i];
  if (diff !== 0) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT");
  if (!supabaseUrl || !serviceRoleKey || !vapidPublic || !vapidPrivate ||
      !vapidSubject || !vapidSubject.startsWith("mailto:")) {
    return json({ error: "Server push configuration is incomplete" }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const { data: jobs, error: claimError } = await supabase.rpc("nx_claim_push_outbox", { p_limit: 20 });
  if (claimError) return json({ error: "Could not claim notification jobs" }, 500);
  if (!jobs?.length) return json({ processed: 0, failed: 0 });

  let processed = 0, failed = 0;
  for (const job of jobs) {
    try {
      let recipients: Array<{ id: string; endpoint: string; p256dh: string; auth_key: string }> = [];
      let title = "Ninh Xá Số";
      let body = "Bạn có thông tin mới từ Tổ dân phố Ninh Xá.";
      let tag = `ninhxa-${job.id}`;
      let targetUrl = "./index.html";

      if (job.event_type === "feedback_created") {
        const { data: feedback, error } = await supabase.from("feedbacks")
          .select("id").eq("id", job.feedback_id).maybeSingle();
        if (error || !feedback) throw new Error("Feedback record unavailable");

        recipients = await getActiveSubscriptions(supabase, "admin");
        body = "Có phản ánh mới gửi tới Ban điều hành.";
        tag = `feedback-${job.feedback_id}`;
        targetUrl = "./index.html?section=admin-feedback";
      } else if (job.event_type === "feedback_replied" || job.event_type === "feedback_resolved") {
        const { data: feedback, error } = await supabase.from("feedbacks")
          .select("id").eq("id", job.feedback_id).maybeSingle();
        if (error || !feedback) throw new Error("Feedback record unavailable");

        const { data: link, error: linkError } = await supabase.from("feedback_push_links")
          .select("subscription_id").eq("feedback_id", job.feedback_id).maybeSingle();
        if (linkError) throw new Error("Feedback device link lookup failed");
        if (link) {
          const { data, error: recipientError } = await supabase.from("push_subscriptions")
            .select("id, endpoint, p256dh, auth_key")
            .eq("id", link.subscription_id).eq("audience", "citizen")
            .eq("is_active", true).maybeSingle();
          if (recipientError) throw new Error("Citizen subscription lookup failed");
          if (data) recipients = [data];
        }
        body = job.event_type === "feedback_resolved"
          ? "Phản ánh của bạn đã được đánh dấu là đã xử lý."
          : "Ban điều hành đã phản hồi phản ánh của bạn.";
        tag = `${job.event_type}-${job.feedback_id}`;
        targetUrl = "./index.html?tab=feedback";
      } else if (job.event_type === "announcement_published") {
        const { data: announcement, error } = await supabase.from("announcements")
          .select("id, title, is_published").eq("id", job.announcement_id).maybeSingle();
        if (error || !announcement || announcement.is_published !== true) {
          // If a notice was unpublished before dispatch, do not send it.
          const { error: completeError } = await supabase.rpc("nx_complete_push_outbox", {
            p_id: job.id, p_success: true, p_error: null,
          });
          if (completeError) throw new Error("Could not close unpublished notice event");
          processed++;
          continue;
        }

        recipients = await getActiveSubscriptions(supabase, "citizen");
        body = `Có thông báo mới: ${String(announcement.title || "Thông báo TDP").slice(0, 120)}`;
        tag = `announcement-${job.announcement_id}`;
        targetUrl = "./index.html?tab=news";
      } else {
        throw new Error("Unknown push event type");
      }

      if (!recipients.length) {
        // No active opted-in recipients; close event without leaking feedback content.
        const { error } = await supabase.rpc("nx_complete_push_outbox", {
          p_id: job.id, p_success: true, p_error: null,
        });
        if (error) throw new Error("Could not close event without recipients");
        processed++;
        continue;
      }

      const payload = JSON.stringify({ title, body, url: targetUrl, tag });
      let delivered = 0;
      const errors: string[] = [];
      for (const sub of recipients) {
        try {
          await webpush.sendNotification({
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth_key },
          }, payload, { TTL: 86400 });
          delivered++;
        } catch (err) {
          const status = Number((err as { statusCode?: number })?.statusCode || 0);
          if (status === 404 || status === 410) {
            // Provider confirms this endpoint is permanently gone. Disable it and
            // do not retry the whole event solely because of this stale recipient.
            const { error: disableError } = await supabase.from("push_subscriptions")
              .update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", sub.id);
            if (disableError) errors.push("Could not deactivate expired endpoint");
          } else {
            // Transient provider/network failures remain retryable with backoff.
            errors.push(`HTTP ${status || "error"}`);
          }
        }
      }
      // Retry the whole event when any endpoint failed. Successful endpoints may
      // receive a duplicate on retry; the stable notification tag replaces the
      // previous notification instead of silently abandoning failed devices.
      if (errors.length > 0) {
        throw new Error(`Delivered ${delivered}/${recipients.length}; retry needed: ${errors.join(", ")}`);
      }
      // If every recipient was a permanently expired 404/410 endpoint, those
      // subscriptions have been disabled above; there is nothing left to retry.

      const { error: completeError } = await supabase.rpc("nx_complete_push_outbox", {
        p_id: job.id, p_success: true, p_error: null,
      });
      if (completeError) throw new Error("Could not mark job complete");
      processed++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Dispatch error";
      await supabase.rpc("nx_complete_push_outbox", {
        p_id: job.id, p_success: false, p_error: msg.slice(0, 500),
      });
      failed++;
    }
  }
  return json({ processed, failed });
});
