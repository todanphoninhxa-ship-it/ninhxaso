// NINH XA SO V1 - Protected push outbox dispatcher
// Deploy only after staging migrations and secrets review.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const allowedOrigin = "https://todanphoninhxa-ship-it.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-nx-push-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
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
      if (job.event_type !== "announcement_published") {
        const { data: feedback, error: feedbackError } = await supabase
          .from("feedbacks").select("id").eq("id", job.feedback_id).maybeSingle();
        if (feedbackError || !feedback) throw new Error("Feedback record unavailable");
      }

      let recipients: Array<{ id: string; endpoint: string; p256dh: string; auth_key: string }> = [];
      if (job.event_type === "announcement_published") {
        const { data, error } = await supabase.from("push_subscriptions")
          .select("id, endpoint, p256dh, auth_key")
          .eq("audience", "citizen").eq("is_active", true);
        if (error) throw new Error("Citizen subscription lookup failed");
        recipients = data || [];
      } else if (job.event_type === "feedback_created") {
        const { data, error } = await supabase.from("push_subscriptions")
          .select("id, endpoint, p256dh, auth_key")
          .eq("audience", "admin").eq("admin_user_id", "96770e00-51d0-494e-91f9-12d2f2dd58fa")
          .eq("is_active", true);
        if (error) throw new Error("Admin subscription lookup failed");
        recipients = data || [];
      } else if (job.event_type === "feedback_replied") {
        const { data: link, error: linkError } = await supabase.from("feedback_push_links")
          .select("subscription_id").eq("feedback_id", job.feedback_id).maybeSingle();
        if (linkError) throw new Error("Feedback device link lookup failed");
        if (link) {
          const { data, error } = await supabase.from("push_subscriptions")
            .select("id, endpoint, p256dh, auth_key")
            .eq("id", link.subscription_id).eq("audience", "citizen")
            .eq("is_active", true).maybeSingle();
          if (error) throw new Error("Citizen subscription lookup failed");
          if (data) recipients = [data];
        }
      }

      if (!recipients.length) {
        // A feedback may have been submitted before any admin device subscribed.
        // Mark this job complete instead of retrying forever; delivery is not guaranteed.
        const { error } = await supabase.rpc("nx_complete_push_outbox", {
          p_id: job.id, p_success: true, p_error: null,
        });
        if (error) throw new Error("Could not close undeliverable job");
        processed++;
        continue;
      }

      const payload = JSON.stringify(job.event_type === "announcement_published"
        ? { title: "Ninh Xá Số", body: "Tổ dân phố vừa đăng thông báo mới.", url: "./index.html", tag: `announcement-${job.announcement_id}` }
        : job.event_type === "feedback_created"
          ? { title: "Ninh Xá Số", body: "Có phản ánh mới gửi tới Ban điều hành.", url: "./index.html", tag: `feedback-${job.feedback_id}` }
          : { title: "Ninh Xá Số", body: "Ban điều hành đã phản hồi phản ánh của bạn.", url: "./index.html", tag: `reply-${job.feedback_id}` });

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
            await supabase.from("push_subscriptions")
              .update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", sub.id);
          }
          errors.push(`HTTP ${status || "error"}`);
        }
      }
      if (delivered === 0) throw new Error(errors.join(", ") || "No push delivered");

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
