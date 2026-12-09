// NINH XA SO V1 - Private Web Push outbox dispatcher
// Deploy only after staging migration, VAPID secrets, and RLS review.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://todanphoninhxa-ship-it.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-nx-push-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const expectedSecret = Deno.env.get("NX_PUSH_DISPATCH_SECRET");
  const suppliedSecret = req.headers.get("x-nx-push-secret");
  if (!expectedSecret || !suppliedSecret || suppliedSecret !== expectedSecret) {
    return json({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:admin@ninhxaso.local";
  if (!supabaseUrl || !serviceRoleKey || !vapidPublic || !vapidPrivate) {
    return json({ error: "Server push configuration is incomplete" }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const { data: jobs, error: claimError } = await supabase.rpc("nx_claim_push_outbox", {
    p_limit: 20,
  });
  if (claimError) return json({ error: "Could not claim notification jobs" }, 500);
  if (!jobs?.length) return json({ processed: 0, message: "No pending notifications" });

  let processed = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      const { data: feedback, error: feedbackError } = await supabase
        .from("feedbacks")
        .select("id, admin_reply")
        .eq("id", job.feedback_id)
        .maybeSingle();
      if (feedbackError || !feedback) throw new Error("Feedback record unavailable");

      let subscriptions: Array<{ id: string; endpoint: string; p256dh: string; auth_key: string }> = [];
      if (job.event_type === "feedback_created") {
        const { data, error } = await supabase
          .from("push_subscriptions")
          .select("id, endpoint, p256dh, auth_key")
          .eq("audience", "admin")
          .eq("is_active", true);
        if (error) throw new Error("Could not load admin subscriptions");
        subscriptions = data || [];
      } else if (job.event_type === "feedback_replied") {
        const { data: link, error: linkError } = await supabase
          .from("feedback_push_links")
          .select("subscription_id")
          .eq("feedback_id", job.feedback_id)
          .maybeSingle();
        if (linkError) throw new Error("Could not load feedback device link");
        if (link) {
          const { data, error } = await supabase
            .from("push_subscriptions")
            .select("id, endpoint, p256dh, auth_key")
            .eq("id", link.subscription_id)
            .eq("audience", "citizen")
            .eq("is_active", true)
            .maybeSingle();
          if (error) throw new Error("Could not load citizen subscription");
          if (data) subscriptions = [data];
        }
      }

      if (subscriptions.length === 0) {
        // No recipient is not a successful delivery. Retry is useful if the admin
        // registers a device shortly after the feedback was submitted.
        throw new Error("No active recipient subscription");
      }

      const payload = JSON.stringify(job.event_type === "feedback_created"
        ? {
            title: "Ninh Xá Số",
            body: "Có phản ánh mới gửi tới Ban điều hành.",
            url: "./index.html",
            tag: `feedback-${job.feedback_id}`,
          }
        : {
            title: "Ninh Xá Số",
            body: "Ban điều hành đã phản hồi phản ánh của bạn.",
            url: "./index.html",
            tag: `reply-${job.feedback_id}`,
          });

      let delivered = 0;
      const errors: string[] = [];
      for (const sub of subscriptions) {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth_key },
            },
            payload,
            { TTL: 60 * 60 * 24 },
          );
          delivered++;
        } catch (err) {
          const statusCode = Number((err as { statusCode?: number })?.statusCode || 0);
          if (statusCode === 404 || statusCode === 410) {
            await supabase.from("push_subscriptions")
              .update({ is_active: false, updated_at: new Date().toISOString() })
              .eq("id", sub.id);
          }
          errors.push(`subscription ${sub.id}: HTTP ${statusCode || "error"}`);
        }
      }

      if (delivered === 0) throw new Error(errors.join("; ") || "All deliveries failed");

      const { error: completeError } = await supabase.rpc("nx_complete_push_outbox", {
        p_id: job.id,
        p_success: true,
        p_error: null,
      });
      if (completeError) throw new Error("Could not mark job complete");
      processed++;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown dispatch error";
      await supabase.rpc("nx_complete_push_outbox", {
        p_id: job.id,
        p_success: false,
        p_error: message.slice(0, 500),
      });
      failed++;
    }
  }

  return json({ processed, failed });
});
