import fs from "node:fs";

const source = fs.readFileSync("supabase/functions/push-dispatch/index.ts", "utf8");
const serviceWorker = fs.readFileSync("sw.js", "utf8");
const appHtml = fs.readFileSync("index.html", "utf8");

if (!source.includes('supabase.rpc("nx_claim_push_outbox", {') || !source.includes("p_exclude_ids: yieldedEventIds")) {
  throw new Error("Dispatcher must claim one event and exclude events already yielded in this invocation");
}
if (!source.includes("claimed < 20")) {
  throw new Error("Dispatcher must retain a bounded maximum of 20 events per invocation");
}
if (/nx_claim_push_outbox["']?\s*[,)]\s*\{\s*p_limit:\s*(?:20|[2-9]\d+)/.test(source)) {
  throw new Error("Dispatcher must not claim a batch of leases that can expire while waiting");
}
if (!source.includes("await renewJobLease(supabase, job)")) {
  throw new Error("Dispatcher must renew the current event lease during fan-out");
}
if (!source.includes("await recordDelivery(supabase, job")) {
  throw new Error("Dispatcher must persist recipient delivery outcomes");
}
if (!source.includes("getRetryAfterSeconds(providerError)")) {
  throw new Error("Dispatcher must honor Retry-After from HTTP 429 push provider responses");
}
if (!source.includes("timeout: 10_000")) {
  throw new Error("Each push provider request must have a bounded timeout");
}
if (!source.includes("p_retry_after_seconds: retryAfterSeconds")) {
  throw new Error("Dispatcher must pass provider Retry-After to the outbox retry scheduler");
}
if (!source.includes("const DB_REQUEST_TIMEOUT_MS = 8_000") ||
    !source.includes("function fetchWithDbTimeout") ||
    !source.includes("global: { fetch: fetchWithDbTimeout }") ||
    !source.includes("callerSignal?.addEventListener") ||
    !source.includes("callerSignal?.removeEventListener")) {
  throw new Error("All Supabase requests must use a bounded 8-second fetch timeout while preserving caller cancellation");
}
if (source.includes(".abortSignal(")) {
  throw new Error("Dispatcher must not use unsupported PostgREST abortSignal builder methods");
}
if (!source.includes("class AmbiguousDatabaseRequestError") ||
    !source.includes("function isAmbiguousDatabaseError") ||
    !source.includes("if (isAmbiguousDatabaseError(err))") ||
    !source.includes("throw new AmbiguousDatabaseRequestError(error)") ||
    !source.includes("yieldJobLease(supabase, job).catch(() => undefined)")) {
  throw new Error("Ambiguous database transport failures must yield the event without consuming its delivery failure budget");
}
if (!source.includes("cause: snapshotError") ||
    !source.includes("cause: deliveryError") ||
    !source.includes("cause: subscriptionsResult.error") ||
    !source.includes('new Error("Feedback record unavailable", { cause: error })') ||
    !source.includes("Expired endpoint deactivation response was ambiguous")) {
  throw new Error("Dispatcher must preserve database transport errors through contextual wrappers");
}
if (!source.includes("Could not confirm notification job claim; retry later") ||
    !source.includes("Could not confirm resumed notification job; retry later")) {
  throw new Error("Ambiguous claim responses must return retryable status and rely on lease recovery");
}
if (!source.includes('import { sendAndRecordDelivery } from "./send-and-record.ts"') ||
    !source.includes("await sendAndRecordDelivery(") ||
    !source.includes('providerOutcome.kind === "accepted"') ||
    !source.includes('providerOutcome.error')) {
  throw new Error("Provider send and delivered-ledger commit must use the fault-injectable ordering boundary");
}
if (!source.includes('recordDelivery(supabase, job, delivery.id, "pending", attemptError, true)')) {
  throw new Error("Provider errors that are retryable must remain pending when the response is ambiguous");
}

if (!source.includes("const DELIVERY_PAGE_SIZE = 500")) {
  throw new Error("Recipient delivery pagination must remain bounded at 500 rows");
}

if (!source.includes("const MAX_DELIVERIES_PER_SLICE = 25")) {
  throw new Error("Dispatcher must cap recipient work per slice");
}
if (!source.includes("const MAX_SLICE_MS = 45_000")) {
  throw new Error("Dispatcher must cap time spent on one event slice");
}
if (!source.includes("const MAX_INVOCATION_MS = 90_000")) {
  throw new Error("Dispatcher must bound total invocation time below the Edge idle timeout");
}
if (!source.includes('supabase.rpc("nx_yield_push_outbox"')) {
  throw new Error("Dispatcher must release the event lease when a slice is yielded");
}
if (!source.includes("if (!jobs?.length && yieldedEventIds.length > 0)")) {
  throw new Error("Dispatcher must resume yielded events when no other event is ready");
}
if (!source.includes("yieldedEventIds.push(job.id)")) {
  throw new Error("Dispatcher must avoid reclaiming a yielded event in the same invocation");
}
if (!source.includes("if (status === 404 || status === 410)") ||
    !source.includes('.update({ is_active: false, updated_at: new Date().toISOString() })') ||
    !source.includes('recordDelivery(supabase, job, delivery.id, "expired", attemptError, true)')) {
  throw new Error("Expired push endpoints must be deactivated and recorded as expired only for HTTP 404/410");
}
if (!source.includes('recordDelivery(supabase, job, delivery.id, "pending", attemptError, true)') ||
    !source.includes("if (status === 429) providerRateLimited = true")) {
  throw new Error("Retryable provider failures must remain pending; HTTP 429 must stop the current event slice");
}
if (!source.includes("if (status === 429) providerRateLimited = true")) {
  throw new Error("Dispatcher must stop fan-out after a provider rate-limit response");
}
if (!source.includes('tag = `feedback-${job.feedback_id}`') ||
    !source.includes('tag = `${job.event_type}-${job.feedback_id}`') ||
    !source.includes('tag = `announcement-${job.announcement_id}`') ||
    !serviceWorker.includes("renotify: false")) {
  throw new Error("Push retries must retain stable event tags and avoid re-alerting an existing notification");
}
if (!serviceWorker.includes("notification-icon.svg") ||
    !serviceWorker.includes("notification-badge.svg") ||
    serviceWorker.includes("new URL('manifest.json', scopeUrl).href")) {
  throw new Error("Push notifications must use real image assets, not the JSON web manifest");
}
if (!serviceWorker.includes("e.request.mode === 'navigate'") ||
    !serviceWorker.includes("requestUrl.pathname === appShellUrl.pathname") ||
    !serviceWorker.includes("caches.match(appShellUrl.href)")) {
  throw new Error("Offline deep links must fall back to the cached index.html app shell");
}
if (!source.includes('targetUrl = "./index.html?section=admin-feedback"') ||
    !source.includes('targetUrl = "./index.html?tab=feedback"') ||
    !source.includes('targetUrl = "./index.html?tab=news"')) {
  throw new Error("Each push event type must retain its approved in-app destination");
}
if (!source.includes('body = "Có phản ánh mới gửi tới Ban điều hành."') ||
    !source.includes('body = job.event_type === "feedback_resolved"') ||
    !source.includes('Có thông báo mới: ${String(announcement.title')) {
  throw new Error("Push payloads must use generic feedback text and only public announcement titles");
}
if (/\\.select\\(["'][^"']*(?:content|author|phone|email)/i.test(source)) {
  throw new Error("Dispatcher must not read private feedback content or personal contact fields for push payloads");
}
if (!source.includes('JSON.stringify({ title, body, url: targetUrl, tag })')) {
  throw new Error("Push provider payload must remain limited to title, body, in-app URL and stable tag");
}
if (!appHtml.includes("params.get('tab')") ||
    !appHtml.includes("params.get('section')") ||
    !appHtml.includes("section === 'admin-feedback' && isAdmin()") ||
    !appHtml.includes("if (tab === 'news' || tab === 'feedback') switchTab(tab);")) {
  throw new Error("Application notification deep links must match dispatcher destinations and preserve admin gating");
}
if (!source.includes("Promise<boolean>")) {
  throw new Error("Large unpublished-announcement cleanup must also be sliced");
}


console.log("Push dispatcher single-claim, bounded batch, lease renewal and delivery ledger checks passed.");
