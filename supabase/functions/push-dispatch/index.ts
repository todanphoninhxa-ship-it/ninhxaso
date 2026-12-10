// NINH XA SO V1 - Protected Web Push outbox dispatcher
// Deploy only after staging migrations and secrets review.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});

const ADMIN_UID = "96770e00-51d0-494e-91f9-12d2f2dd58fa";
const DELIVERY_PAGE_SIZE = 500;
const DB_REQUEST_TIMEOUT_MS = 8_000;
const MAX_DELIVERIES_PER_SLICE = 25;
const MAX_SLICE_MS = 45_000;
const MAX_INVOCATION_MS = 90_000;

type OutboxJob = {
  id: number;
  event_type: string;
  feedback_id: string | null;
  announcement_id: string | null;
  lease_token: string;
};

type PushSubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  is_active: boolean;
};

type DeliveryRow = {
  id: number;
  subscription_id: string | null;
  attempts: number;
};


class AmbiguousDatabaseRequestError extends Error {
  constructor(cause?: unknown) {
    super("Supabase request failed before a response; database outcome may be ambiguous", { cause });
    this.name = "AmbiguousDatabaseRequestError";
  }
}

function isAmbiguousDatabaseError(error: unknown, depth = 0): boolean {
  if (depth > 3 || !error || typeof error !== "object") return false;
  if (error instanceof AmbiguousDatabaseRequestError) return true;
  const candidate = error as { name?: unknown; message?: unknown; cause?: unknown };
  const name = typeof candidate.name === "string" ? candidate.name : "";
  const message = typeof candidate.message === "string" ? candidate.message : "";
  if (name === "FetchError" || name === "AmbiguousDatabaseRequestError" ||
      /fetch failed|network request failed|connection (?:reset|closed|refused)|timed? ?out|aborted/i.test(message)) {
    return true;
  }
  return isAmbiguousDatabaseError(candidate.cause, depth + 1);
}

async function fetchWithDbTimeout(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const callerSignal = init.signal ?? (input instanceof Request ? input.signal : undefined);
  const abortFromCaller = () => controller.abort(callerSignal?.reason);

  if (callerSignal?.aborted) abortFromCaller();
  else callerSignal?.addEventListener("abort", abortFromCaller, { once: true });

  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, DB_REQUEST_TIMEOUT_MS);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (callerSignal?.aborted && !timedOut) throw error;
    // A timeout, DNS failure, reset, or lost response can happen after the
    // database committed. Treat all transport failures as ambiguous and let
    // the lease be yielded/recovered instead of charging a processing failure.
    throw new AmbiguousDatabaseRequestError(error);
  } finally {
    clearTimeout(timeoutId);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  }
}

async function completeJob(
  supabase: any,
  job: OutboxJob,
  success: boolean,
  errorMessage: string | null = null,
  retryAfterSeconds: number | null = null,
) {
  const { error } = await supabase.rpc("nx_complete_push_outbox", {
    p_id: job.id,
    p_lease_token: job.lease_token,
    p_success: success,
    p_error: errorMessage,
    p_retry_after_seconds: retryAfterSeconds,
  });
  if (error) throw new Error("Could not complete outbox job under its current lease", { cause: error });
}

async function renewJobLease(supabase: any, job: OutboxJob) {
  const { data, error } = await supabase.rpc("nx_renew_push_outbox", {
    p_id: job.id,
    p_lease_token: job.lease_token,
  });
  if (error) throw new Error("Could not renew outbox job lease", { cause: error });
  if (data !== true) throw new Error("Outbox job lease expired or is no longer owned");
}

async function yieldJobLease(supabase: any, job: OutboxJob) {
  const { error } = await supabase.rpc("nx_yield_push_outbox", {
    p_id: job.id,
    p_lease_token: job.lease_token,
  });
  if (error) throw new Error("Could not safely yield the current outbox slice", { cause: error });
}


function getRetryAfterSeconds(error: unknown): number | null {
  const headers = (error as { headers?: Headers | Record<string, string> } | null)?.headers;
  let raw: string | null = null;

  if (headers instanceof Headers) {
    raw = headers.get("retry-after");
  } else if (headers && typeof headers === "object") {
    const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === "retry-after");
    raw = entry ? String(entry[1]) : null;
  }

  if (!raw) return null;
  const trimmed = raw.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(2_592_000, Math.ceil(seconds));
  }

  const retryAt = Date.parse(trimmed);
  if (!Number.isFinite(retryAt)) return null;
  return Math.min(2_592_000, Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)));
}

async function snapshotRecipients(
  supabase: any,
  job: OutboxJob,
  subscriptionIds: string[],
) {
  const { error } = await supabase.rpc("nx_snapshot_push_recipients", {
    p_id: job.id,
    p_lease_token: job.lease_token,
    p_subscription_ids: subscriptionIds,
  });
  if (error) throw new Error("Could not persist the empty recipient snapshot", { cause: error });
}

async function recordDelivery(
  supabase: any,
  job: OutboxJob,
  deliveryId: number,
  status: "pending" | "delivered" | "expired" | "skipped",
  errorMessage: string | null,
  attempted: boolean,
) {
  const { error } = await supabase.rpc("nx_record_push_delivery", {
    p_event_id: job.id,
    p_lease_token: job.lease_token,
    p_delivery_id: deliveryId,
    p_status: status,
    p_error: errorMessage,
    p_attempted: attempted,
  });
  if (error) throw new Error("Could not record recipient delivery under the current event lease", { cause: error });
}

async function skipPendingDeliveries(
  supabase: any,
  job: OutboxJob,
  reason: string,
  invocationStartedAt: number,
): Promise<boolean> {
  let lastDeliveryId = 0;
  let processed = 0;
  const startedAt = Date.now();
  while (true) {
    const { data, error } = await supabase.from("push_outbox_deliveries")
      .select("id")
      .eq("event_id", job.id)
      .eq("status", "pending")
      .gt("id", lastDeliveryId)
      .order("id", { ascending: true })
      .range(0, DELIVERY_PAGE_SIZE - 1)
      ;

    if (error) throw new Error("Could not load pending deliveries to skip", { cause: error });
    const rows = (data || []) as Array<{ id: number }>;
    if (rows.length === 0) break;

    lastDeliveryId = rows[rows.length - 1].id;
    for (const row of rows) {
      if (
        processed >= MAX_DELIVERIES_PER_SLICE ||
        Date.now() - invocationStartedAt >= MAX_INVOCATION_MS ||
        (processed > 0 && Date.now() - startedAt >= MAX_SLICE_MS)
      ) return true;
      await recordDelivery(supabase, job, row.id, "skipped", reason, false);
      processed++;
    }
    if (rows.length < DELIVERY_PAGE_SIZE) break;
  }
  return false;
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
    global: { fetch: fetchWithDbTimeout },
  });
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  let processed = 0, failed = 0, yielded = 0, claimedEvents = 0;
  const invocationStartedAt = Date.now();
  const yieldedEventIds: number[] = [];

  // Work one bounded slice per event, then yield its lease so untouched events
  // can run first. Excluding already-yielded IDs prevents this invocation from
  // immediately reclaiming the same large event.
  for (
    let claimed = 0;
    claimed < 20 && Date.now() - invocationStartedAt < MAX_INVOCATION_MS;
    claimed++
  ) {
    const { data: jobs, error: claimError } = await supabase.rpc("nx_claim_push_outbox", {
      p_limit: 1,
      p_exclude_ids: yieldedEventIds,
    });
    if (claimError) {
      // Claim may have committed while its response was lost. Do not charge a
      // delivery failure; the 15-minute lease recovery will safely reclaim it.
      return json({ error: "Could not confirm notification job claim; retry later" }, 503);
    }

    // If all other ready events have had their turn, let this invocation resume
    // one of its own yielded events instead of waiting for the next scheduler tick.
    let claimedJobs = jobs || [];
    if (!jobs?.length && yieldedEventIds.length > 0) {
      const { data: resumedJobs, error: resumeError } = await supabase.rpc("nx_claim_push_outbox", {
        p_limit: 1,
        p_exclude_ids: [],
      });
      if (resumeError) {
        // As above, the claim result is ambiguous; leave lease recovery to the DB.
        return json({ error: "Could not confirm resumed notification job; retry later" }, 503);
      }
      claimedJobs = resumedJobs || [];
    }
    if (!claimedJobs.length) break;

    const job = claimedJobs[0] as OutboxJob;
    claimedEvents++;
    let retryAfterSeconds: number | null = null;
    try {
      const { data: outboxState, error: outboxStateError } = await supabase.from("push_outbox")
        .select("recipients_snapshotted_at")
        .eq("id", job.id)
        .maybeSingle()
        ;
      if (outboxStateError) throw new Error("Outbox event state unavailable", { cause: outboxStateError });
      if (!outboxState) throw new Error("Outbox event state unavailable");
      const recipientsSnapshotted = Boolean(outboxState.recipients_snapshotted_at);

      let title = "Ninh Xá Số";
      let body = "Bạn có thông tin mới từ Tổ dân phố Ninh Xá.";
      let tag = `ninhxa-${job.id}`;
      let targetUrl = "./index.html";

      if (job.event_type === "feedback_created") {
        const { data: feedback, error } = await supabase.from("feedbacks")
          .select("id").eq("id", job.feedback_id).maybeSingle()
          ;
        if (error) throw new Error("Feedback record unavailable", { cause: error });
        if (!feedback) throw new Error("Feedback record unavailable");

        body = "Có phản ánh mới gửi tới Ban điều hành.";
        tag = `feedback-${job.feedback_id}`;
        targetUrl = "./index.html?section=admin-feedback";
      } else if (job.event_type === "feedback_replied" || job.event_type === "feedback_resolved") {
        const { data: feedback, error } = await supabase.from("feedbacks")
          .select("id").eq("id", job.feedback_id).maybeSingle()
          ;
        if (error) throw new Error("Feedback record unavailable", { cause: error });
        if (!feedback) throw new Error("Feedback record unavailable");

        body = job.event_type === "feedback_resolved"
          ? "Phản ánh của bạn đã được đánh dấu là đã xử lý."
          : "Ban điều hành đã phản hồi phản ánh của bạn.";
        tag = `${job.event_type}-${job.feedback_id}`;
        targetUrl = "./index.html?tab=feedback";
      } else if (job.event_type === "announcement_published") {
        const { data: announcement, error } = await supabase.from("announcements")
          .select("id, title, is_published").eq("id", job.announcement_id).maybeSingle()
          ;
        if (error) throw new Error("Announcement record lookup failed", { cause: error });
        if (!announcement || announcement.is_published !== true) {
          if (!recipientsSnapshotted) {
            await snapshotRecipients(supabase, job, []);
          } else {
            const skipSliceYielded = await skipPendingDeliveries(
              supabase,
              job,
              "Announcement unpublished before delivery",
              invocationStartedAt,
            );
            if (skipSliceYielded) {
              await yieldJobLease(supabase, job);
              yieldedEventIds.push(job.id);
              yielded++;
              continue;
            }
          }
          await completeJob(supabase, job, true);
          processed++;
          continue;
        }

        body = `Có thông báo mới: ${String(announcement.title || "Thông báo TDP").slice(0, 120)}`;
        tag = `announcement-${job.announcement_id}`;
        targetUrl = "./index.html?tab=news";
      } else {
        throw new Error("Unknown push event type");
      }

      if (!recipientsSnapshotted) {
        const { error: snapshotError } = await supabase.rpc("nx_snapshot_push_recipients_from_db", {
          p_id: job.id,
          p_lease_token: job.lease_token,
        });
        if (snapshotError) throw new Error("Could not persist the database-side recipient snapshot", { cause: snapshotError });
      }

      const errors: string[] = [];
      let lastDeliveryId = 0;
      let sliceProcessed = 0;
      let yieldedForSlice = false;
      let providerRateLimited = false;
      const sliceStartedAt = Date.now();

      // Process every pending recipient in bounded, stable ID pages. Successful
      // rows leave the pending set; retries restart at ID 0 and only revisit
      // recipients that have not reached a terminal state.
      while (true) {
        const { data: deliveries, error: deliveryError } = await supabase.from("push_outbox_deliveries")
          .select("id, subscription_id, attempts")
          .eq("event_id", job.id)
          .eq("status", "pending")
          .gt("id", lastDeliveryId)
          .order("id", { ascending: true })
          .range(0, DELIVERY_PAGE_SIZE - 1)
          ;
        if (deliveryError) throw new Error("Could not load pending recipient delivery page", { cause: deliveryError });

        const pendingDeliveries = (deliveries || []) as DeliveryRow[];
        if (!pendingDeliveries.length) break;
        lastDeliveryId = pendingDeliveries[pendingDeliveries.length - 1].id;

        const subscriptionIds = pendingDeliveries
          .map((delivery) => delivery.subscription_id)
          .filter((id): id is string => Boolean(id));
        const subscriptionsResult = subscriptionIds.length
          ? await supabase.from("push_subscriptions")
            .select("id, endpoint, p256dh, auth_key, is_active")
            .in("id", subscriptionIds)
            
          : { data: [], error: null };
        if (subscriptionsResult.error) throw new Error("Could not load snapshotted subscriptions", { cause: subscriptionsResult.error });

        const subscriptionById = new Map<string, PushSubscriptionRow>(
          ((subscriptionsResult.data || []) as PushSubscriptionRow[]).map((subscription) => [subscription.id, subscription]),
        );

        for (const delivery of pendingDeliveries) {
          if (
            sliceProcessed >= MAX_DELIVERIES_PER_SLICE ||
            Date.now() - invocationStartedAt >= MAX_INVOCATION_MS ||
            (sliceProcessed > 0 && Date.now() - sliceStartedAt >= MAX_SLICE_MS)
          ) {
            yieldedForSlice = true;
            break;
          }
          await renewJobLease(supabase, job);

          const subscription = delivery.subscription_id
            ? subscriptionById.get(delivery.subscription_id)
            : undefined;

          if (!subscription || !subscription.is_active) {
            await recordDelivery(supabase, job, delivery.id, "skipped", "Subscription is no longer active", false);
            sliceProcessed++;
            continue;
          }

          // Provider acceptance and the database ledger cannot commit atomically. A timeout after provider acceptance may be retried; stable event tags and Service Worker renotify:false mitigate visible duplicates.
          let providerError: unknown = null;
          try {
            await webpush.sendNotification({
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth_key },
            }, JSON.stringify({ title, body, url: targetUrl, tag }), {
              TTL: 86400,
              timeout: 10_000,
            });
          } catch (err) {
            providerError = err;
          }

          if (providerError === null) {
            await recordDelivery(supabase, job, delivery.id, "delivered", null, true);
            sliceProcessed++;
          } else {
            const status = Number((providerError as { statusCode?: number })?.statusCode || 0);
            const attemptError = `HTTP ${status || "error"}`;

            if (status === 429) {
              retryAfterSeconds = Math.max(
                retryAfterSeconds ?? 0,
                getRetryAfterSeconds(providerError) ?? 0,
              );
            }

            if (status === 404 || status === 410) {
              await renewJobLease(supabase, job);
              const { data: disabled, error: disableError } = await supabase.from("push_subscriptions")
                .update({ is_active: false, updated_at: new Date().toISOString() })
                .eq("id", subscription.id)
                .select("id")
                .maybeSingle();

              if (disableError && isAmbiguousDatabaseError(disableError)) {
                throw new Error("Expired endpoint deactivation response was ambiguous", { cause: disableError });
              }
              if (!disableError && disabled) {
                await recordDelivery(supabase, job, delivery.id, "expired", attemptError, true);
              } else {
                await recordDelivery(supabase, job, delivery.id, "pending", "Could not deactivate expired endpoint", true);
                errors.push("Could not deactivate expired endpoint");
              }
            } else {
              await recordDelivery(supabase, job, delivery.id, "pending", attemptError, true);
              errors.push(attemptError);
              if (status === 429) providerRateLimited = true;
            }
            sliceProcessed++;
          }

          if (providerRateLimited) break;
        }

        if (providerRateLimited || yieldedForSlice) break;
        if (pendingDeliveries.length < DELIVERY_PAGE_SIZE) break;
      }

      if (providerRateLimited) {
        throw new Error("Push provider rate limited this event; retry scheduled using Retry-After when available");
      }
      if (errors.length > 0) {
        throw new Error(`${errors.length} recipient deliveries remain retryable: ${errors.join(", ")}`);
      }
      if (yieldedForSlice) {
        await yieldJobLease(supabase, job);
        yieldedEventIds.push(job.id);
        yielded++;
        continue;
      }

      const { count: pendingCount, error: pendingCountError } = await supabase.from("push_outbox_deliveries")
        .select("id", { count: "exact", head: true })
        .eq("event_id", job.id)
        .eq("status", "pending")
        ;
      if (pendingCountError) throw new Error("Could not verify pending delivery count", { cause: pendingCountError });
      if ((pendingCount || 0) > 0 || errors.length > 0) {
        throw new Error(`${pendingCount || 0} recipient deliveries remain pending: ${errors.join(", ")}`);
      }

      await completeJob(supabase, job, true);
      processed++;
    } catch (err) {
      if (isAmbiguousDatabaseError(err)) {
        // A transport failure may have happened after the database committed.
        // Yield without charging a delivery failure; if the yield RPC also
        // fails, lease recovery safely reclaims it.
        await yieldJobLease(supabase, job).catch(() => undefined);
        yieldedEventIds.push(job.id);
        yielded++;
        continue;
      }
      const msg = err instanceof Error ? err.message : "Dispatch error";
      // If the lease was lost/expired, this fails safely; the next claim or
      // dead-letter sweep will recover the event after lease expiry.
      await completeJob(
        supabase,
        job,
        false,
        msg.slice(0, 500),
        retryAfterSeconds,
      ).catch(() => undefined);
      failed++;
    }
  }
  const durationMs = Date.now() - invocationStartedAt;
  const metrics = { component: "push-dispatch", claimed: claimedEvents, processed, failed, yielded, duration_ms: durationMs };
  console.info(JSON.stringify(metrics));
  return json(metrics);
});
