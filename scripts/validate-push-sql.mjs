import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = "supabase/migrations";
const diagnosticsPath = "supabase/diagnostics/20261210_push_security_preflight.sql";
const migrations = [
  "20261210000000_web_push_tables.sql",
  "20261210144024_feedback_location_private_attachments.sql",
  "20261211000000_feedback_push_atomic_rpc.sql",
  "20261211002608_feedback_lifecycle_access_history.sql",
  "20261211002910_feedback_service_role_policies_and_pending_guard.sql",
  "20261211003222_feedback_legacy_state_baseline.sql",
  "20261212000000_announcement_push_events.sql",
  "20261213000000_web_push_worker_rpc.sql",
  "20261214000000_push_rate_limits.sql",
  "20261215000000_secure_rls_admin_uid.sql",
  "20261216000000_feedback_resolution_push.sql",
  "20261216010000_feedback_idempotency.sql",
  "20261217000000_feedback_edge_only.sql",
  "20261218000000_outbox_lease_recovery.sql",
  "20261219000000_outbox_delivery_ledger.sql",
  "20261220000000_push_retry_after.sql",
  "20261221000000_push_fair_chunking.sql",
  "20261222000000_push_fair_queue_indexes.sql",
  "20261223000000_push_snapshot_in_database.sql",
  "20261224000000_optimize_rls_and_fk_indexes.sql",
  "20261225000000_feedback_multiple_attachments.sql",
  "20261226000000_audit_writer_schema_contract.sql",
  "20261227000000_audit_logs_immutable.sql",
  "20261228000000_feedback_admin_atomic_audit.sql",
  "20261229000000_feedback_attachment_cleanup_recovery.sql",
];

// Check every migration in the folder for a numeric, unique version.
const allMigrationFiles = fs.readdirSync(root).filter((file) => file.endsWith(".sql"));
const allVersions = allMigrationFiles.map((file) => ({ file, version: file.match(/^([0-9]+)_/)?.[1] }));
if (allVersions.some(({ version }) => !version || version.length !== 14)) {
  throw new Error("Every SQL migration must use a 14-digit numeric timestamp version");
}
const versionOwners = new Map();
for (const { file, version } of allVersions) {
  if (versionOwners.has(version)) {
    throw new Error(`Duplicate SQL migration version ${version}: ${versionOwners.get(version)} and ${file}`);
  }
  versionOwners.set(version, file);
}
const versions = migrations.map((file) => file.match(/^([0-9]+)_/)?.[1]);
if (versions.some((version, index) => index > 0 && BigInt(version) <= BigInt(versions[index - 1]))) {
  throw new Error("Required SQL migrations are not listed in strictly increasing version order");
}
for (const file of migrations) {
  if (!fs.existsSync(path.join(root, file))) throw new Error(`Missing required migration: ${file}`);
}

// Keep the read-only staging migration-history preflight in exact sync with
// every migration file: no omitted, duplicated, stale, or out-of-order versions.
const preflightSql = fs.readFileSync(diagnosticsPath, "utf8");
const historyBlock = preflightSql.match(/where version in \(([\s\S]*?)\)\s*order by version;/i);
if (!historyBlock) throw new Error("Staging preflight migration-history query is missing");
const preflightVersions = [...historyBlock[1].matchAll(/'(\d{14})'/g)].map((match) => match[1]);
const expectedPreflightVersions = allVersions.map(({ version }) => version).sort();
if (preflightVersions.length !== expectedPreflightVersions.length ||
    preflightVersions.some((version, index) => version !== expectedPreflightVersions[index])) {
  throw new Error("Staging preflight migration versions must exactly match all migration files in ascending order");
}

const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const base = read("20261210000000_web_push_tables.sql");
const feedbackAttachments = read("20261210144024_feedback_location_private_attachments.sql");
const feedbackRpc = read("20261211000000_feedback_push_atomic_rpc.sql");
const announcement = read("20261212000000_announcement_push_events.sql");
const worker = read("20261213000000_web_push_worker_rpc.sql");
const rate = read("20261214000000_push_rate_limits.sql");
const rls = read("20261215000000_secure_rls_admin_uid.sql");
const resolution = read("20261216000000_feedback_resolution_push.sql");
const edgeOnly = read("20261217000000_feedback_edge_only.sql");
const recovery = read("20261218000000_outbox_lease_recovery.sql");
const deliveryLedger = read("20261219000000_outbox_delivery_ledger.sql");
const retryAfter = read("20261220000000_push_retry_after.sql");
const fairChunking = read("20261221000000_push_fair_chunking.sql");
const fairQueueIndexes = read("20261222000000_push_fair_queue_indexes.sql");
const databaseSnapshot = read("20261223000000_push_snapshot_in_database.sql");
const performance = read("20261224000000_optimize_rls_and_fk_indexes.sql");
const feedbackMultipleAttachments = read("20261225000000_feedback_multiple_attachments.sql");
const auditLogsImmutable = read("20261227000000_audit_logs_immutable.sql");
const feedbackAdminAtomic = read("20261228000000_feedback_admin_atomic_audit.sql");
const feedbackAttachmentCleanup = read("20261229000000_feedback_attachment_cleanup_recovery.sql");
const auditWriter = fs.readFileSync("supabase/functions/audit-write/index.ts", "utf8");
const feedbackIdempotency = read("20261216010000_feedback_idempotency.sql");
const diagnostics = fs.readFileSync(diagnosticsPath, "utf8");
const workflow = fs.readFileSync(".github/workflows/validate-ninhxa-v1.yml", "utf8");
const idempotencyPostflight = fs.readFileSync("supabase/diagnostics/20261210_feedback_idempotency_postflight.sql", "utf8");
const runtimeAudit = fs.readFileSync("supabase/diagnostics/20261219_outbox_runtime_audit.sql", "utf8");
const fairQueueExplain = fs.readFileSync("supabase/diagnostics/20261222_fair_queue_explain.sql", "utf8");
const performanceContract = fs.readFileSync("scripts/tests/staging-performance-contract.sql", "utf8");
const dispatcher = fs.readFileSync("supabase/functions/push-dispatch/index.ts", "utf8");
const retryAfterParser = fs.readFileSync("supabase/functions/push-dispatch/retry-after.ts", "utf8");
const appHtml = fs.readFileSync("index.html", "utf8");
const citizenRegister = fs.readFileSync("supabase/functions/push-register-citizen/index.ts", "utf8");
const citizenUnregister = fs.readFileSync("supabase/functions/push-unregister-citizen/index.ts", "utf8");
const feedbackCreate = fs.readFileSync("supabase/functions/feedback-create/index.ts", "utf8");

function requireText(source, pattern, label) {
  if (!pattern.test(source)) throw new Error(`SQL static check failed: ${label}`);
}
function forbidText(source, pattern, label) {
  if (pattern.test(source)) throw new Error(`Unsafe SQL pattern found: ${label}`);
}

const sensitiveLogPattern = /console\.(?:log|info|warn|error)\([^\n]*(?:token(?!Error)|endpoint|private)/i;

function runSensitiveLogGuardSelfTests() {
  const cases = [
    { name: "raw token is rejected", source: 'console.error("failed", token);', expected: true },
    { name: "access token is rejected", source: 'console.warn("failed", accessToken);', expected: true },
    { name: "endpoint is rejected", source: 'console.error("failed", endpoint);', expected: true },
    { name: "private key is rejected", source: 'console.error("failed", privateKey);', expected: true },
    { name: "tokenError.message is not a token leak", source: 'console.error("Could not persist credential:", tokenError.message);', expected: false },
    { name: "unrelated error message is allowed", source: 'console.error("request failed:", requestError.message);', expected: false },
  ];

  for (const testCase of cases) {
    assert.equal(
      sensitiveLogPattern.test(testCase.source),
      testCase.expected,
      `Sensitive-log guard self-test failed: ${testCase.name}`,
    );
  }
}

runSensitiveLogGuardSelfTests();

function extractSqlBranch(source, startMarker, endMarker, label) {
  const start = source.indexOf(startMarker);
  if (start < 0) throw new Error(`SQL static check failed: missing ${label} branch`);
  const bodyStart = start + startMarker.length;
  const end = source.indexOf(endMarker, bodyStart);
  if (end < 0) throw new Error(`SQL static check failed: unterminated ${label} branch`);
  return source.slice(bodyStart, end);
}

// Push data is private to service_role; verify every private table.
const privateTables = [
  ["push_subscriptions", base],
  ["feedback_push_links", base],
  ["push_outbox", base],
  ["push_rate_limits", rate],
  ["push_outbox_recovery_log", recovery],
  ["push_outbox_deliveries", deliveryLedger],
];
for (const [table, sql] of privateTables) {
  requireText(sql, new RegExp(`alter table public\.${table} enable row level security`, "i"), `${table}: RLS enabled`);
  requireText(sql, new RegExp(`revoke all on public\.${table} from anon, authenticated`, "i"), `${table}: revoke client table access`);
  requireText(sql, new RegExp(`grant all on public\.${table} to service_role`, "i"), `${table}: service role access`);
}

// Validate each privileged RPC independently.
const rpcSources = [feedbackIdempotency, databaseSnapshot, fairChunking, retryAfter, deliveryLedger, recovery, feedbackRpc, rate, worker];
for (const fn of ["nx_create_feedback_with_push_link", "nx_claim_push_outbox", "nx_yield_push_outbox", "nx_renew_push_outbox", "nx_complete_push_outbox", "nx_check_push_rate_limit", "nx_requeue_dead_push_outbox", "nx_snapshot_push_recipients", "nx_snapshot_push_recipients_from_db", "nx_record_push_delivery"]) {
  const marker = `create or replace function public.${fn}`.toLowerCase();
  let functionBody = null;
  for (const sql of rpcSources) {
    const startAt = sql.toLowerCase().indexOf(marker);
    if (startAt < 0) continue;
    const endAt = sql.indexOf("$function$;", startAt);
    if (endAt < 0) throw new Error(`SQL static check failed: unterminated RPC ${fn}`);
    functionBody = sql.slice(startAt, endAt + "$function$;".length);
    break;
  }
  if (!functionBody) throw new Error(`SQL static check failed: missing RPC ${fn}`);
  requireText(functionBody, /security definer[\s\S]*?set search_path = ''/i, `${fn}: hardened definer search path`);
  requireText(functionBody, /auth\.role\(\)[\s\S]{0,100}service_role required/i, `${fn}: service role guard`);
}
for (const [name, sql] of [["feedback idempotency RPC", feedbackIdempotency], ["feedback RPC", feedbackRpc], ["worker RPC", worker], ["rate RPC", rate], ["recovery RPC", recovery], ["delivery ledger RPC", deliveryLedger], ["Retry-After RPC", retryAfter], ["fair chunk RPC", fairChunking]]) {
  requireText(sql, /revoke all on function[\s\S]*?from public, anon, authenticated/i, `${name}: revoke function execution`);
  requireText(sql, /grant execute on function[\s\S]*?to service_role/i, `${name}: grant service role execution`);
}

requireText(base, /audience = 'admin'[\s\S]*?admin_user_id = '96770e00-51d0-494e-91f9-12d2f2dd58fa'/i, "fixed admin ownership");
requireText(base, /audience = 'citizen'[\s\S]*?device_token_hash is not null/i, "citizen token hash ownership");
requireText(feedbackRpc, /length\(trim\(p_content\)\) < 5[\s\S]*?length\(p_content\) > 2000/i, "feedback content bounds");
requireText(announcement, /announcement_published/i, "announcement event");
requireText(worker, /for update skip locked/i, "concurrent worker claim locking");
requireText(worker, /attempts < 12/i, "worker retry ceiling");
requireText(recovery, /lease_token = gen_random_uuid\(\)/i, "each outbox claim receives a unique lease token");
requireText(recovery, /lease_token = p_lease_token/i, "completion is bound to the claim lease");
requireText(recovery, /nx_renew_push_outbox/i, "long-running worker can renew its lease");
requireText(recovery, /dead_lettered_at = now\(\)[\s\S]*?attempts >= 12/i, "expired final attempt becomes dead-lettered");
requireText(recovery, /push_outbox_recovery_log/i, "manual recovery is audited");
requireText(recovery, /nx_requeue_dead_push_outbox/i, "dead-letter recovery RPC exists");
requireText(deliveryLedger, /recipients_snapshotted_at/i, "recipient snapshot is immutable across retries");
requireText(deliveryLedger, /on conflict \(event_id, subscription_id\) do nothing/i, "recipient snapshot insert is idempotent");
requireText(deliveryLedger, /Cannot complete before recipient snapshot is recorded/i, "event completion requires a recipient snapshot");
requireText(deliveryLedger, /Cannot complete while recipient deliveries remain pending/i, "event completion cannot abandon pending recipients");
requireText(deliveryLedger, /p_lease_token uuid[\s\S]*?p_delivery_id bigint/i, "delivery ledger updates require an event lease");
requireText(retryAfter, /p_retry_after_seconds integer default null/i, "completion RPC accepts an optional provider Retry-After delay");
requireText(retryAfter, /coalesce\(p_retry_after_seconds, 0\)/i, "provider Retry-After can extend normal exponential backoff");
requireText(retryAfter, /p_retry_after_seconds < 0[\s\S]*?p_retry_after_seconds > 2592000/i, "provider Retry-After is bounded to 30 days");
requireText(fairChunking, /lease_expirations integer not null default 0/i, "worker lease expirations are tracked separately from delivery failures");
requireText(fairChunking, /last_yielded_at timestamptz/i, "yielded events retain a fairness scheduling timestamp");
requireText(fairChunking, /p_exclude_ids bigint\[\] default/i, "claim RPC can exclude events already yielded in the current invocation");
requireText(fairChunking, /order by coalesce\(o\.last_yielded_at, o\.created_at\) asc/i, "round-robin scheduling moves yielded events behind older waiting work");
requireText(fairChunking, /nx_yield_push_outbox/i, "worker can release a lease without recording a delivery failure");
requireText(fairChunking, /attempts = v_next_attempt/i, "delivery failure count increments only when completion fails");
requireText(fairChunking, /lease_expirations = o\.lease_expirations \+ 1/i, "expired worker leases have an independent recovery counter");
requireText(fairChunking, /prior_lease_expirations integer not null default 0/i, "dead-letter recovery audit stores the prior expired-lease count");
requireText(fairChunking, /lease_expirations = 0/i, "manual dead-letter recovery resets expired-lease budget");
requireText(fairQueueIndexes, /push_outbox_fair_claim_idx/i, "fair outbox scheduling uses an expression index");
requireText(fairQueueIndexes, /push_outbox_expired_lease_idx/i, "expired worker leases have a dedicated recovery index");
requireText(fairQueueIndexes, /push_outbox_deliveries_pending_cursor_idx/i, "pending recipient cursor pagination uses a partial index");
requireText(fairQueueIndexes, /where status = 'pending'/i, "delivery cursor index excludes terminal ledger rows");
requireText(citizenRegister, /req\.headers\.get\("origin"\) !== allowedOrigin/i, "citizen registration enforces the exact app origin");
requireText(citizenRegister, /VAPID_PUBLIC_KEY/i, "citizen registration requires the configured VAPID public key");
requireText(appHtml, /PUSH_CLIENT_ENABLED = false/i, "client push opt-in remains disabled until staging approval");
requireText(appHtml, /PUSH_VAPID_PUBLIC_KEY = ''/i, "client has no unconfigured VAPID public key");
requireText(appHtml, /async function requestPushPermissionFromUserAction/i, "push permission flow is asynchronous and user-triggered");
requireText(appHtml, /Notification[.]requestPermission[(][)]/i, "notification permission request is explicit");
if (/\bid=["']citizenPush(?:Enable|Disable)Btn["']/i.test(appHtml)) {
  throw new Error("SQL static check failed: citizen push controls must remain absent until explicit staging approval");
}
requireText(appHtml, /id="adminPushEnableBtn"[^>]*disabled/i, "admin push opt-in control is disabled by default");
requireText(appHtml, /newlyCreatedSubscription[.]unsubscribe[(][)]/i, "failed server registration cleans up a newly created browser subscription");
requireText(citizenRegister, /crypto\.subtle\.digest\("SHA-256"/i, "citizen device token is hashed before storage");
requireText(citizenRegister, /device_token_hash:\s*tokenHash/i, "only the device token hash is stored");
requireText(citizenRegister, /allowedPushHost/i, "citizen registration restricts push endpoint providers");
requireText(citizenRegister, /PushSubscriptionOptions[.]applicationServerKey/i, "citizen registration documents the client-asserted VAPID key limitation");
requireText(citizenRegister, /not cryptographic proof/i, "citizen registration does not overstate VAPID key verification");
requireText(citizenUnregister, /headers[.]get[(]"origin"[)] !== allowedOrigin/i, "citizen unsubscribe enforces the exact app origin");
requireText(citizenUnregister, /deviceToken/i, "citizen unsubscribe requires a device ownership token");
const adminRegister = fs.readFileSync("supabase/functions/push-register-admin/index.ts", "utf8");
const adminUnregister = fs.readFileSync("supabase/functions/push-unregister-admin/index.ts", "utf8");
requireText(adminRegister, /auth[.]getUser[(][)][\s\S]*?authData[.]user[?][.]id !== ADMIN_UID/i, "admin registration verifies the exact authenticated admin UID");
requireText(adminUnregister, /auth[.]getUser[(][)][\s\S]*?data[.]user[?][.]id !== ADMIN_UID/i, "admin unsubscribe verifies the exact authenticated admin UID");
requireText(adminRegister, /headers[.]get[(]"origin"[)] !== allowedOrigin/i, "admin registration enforces the exact app origin");
requireText(adminUnregister, /headers[.]get[(]"origin"[)] !== allowedOrigin/i, "admin unsubscribe enforces the exact app origin");
requireText(citizenUnregister, /device_token_hash", hash/i, "citizen unsubscribe is bound to the hashed device token");
requireText(feedbackCreate, /nx_create_feedback_with_push_link/i, "feedback creation uses the atomic database RPC");
requireText(feedbackAttachments, /add column if not exists location text/i, "feedback location is stored separately");
requireText(feedbackAttachments, /add column if not exists image_path text/i, "feedback image path is stored separately");
requireText(feedbackAttachments, /feedback-attachments/i, "feedback images use the private storage bucket");
requireText(feedbackMultipleAttachments, /add column if not exists image_paths text\[\]/i, "feedback supports multiple attachment paths");
requireText(feedbackMultipleAttachments, /cardinality\(image_paths\) <= 3/i, "feedback attachment count is capped at three");
requireText(feedbackMultipleAttachments, /file_size_limit = 10485760/i, "private feedback bucket allows files up to 10 MB");
requireText(feedbackCreate, /MAX_IMAGES = 3/i, "feedback endpoint caps attachments at three");
requireText(feedbackCreate, /MAX_COMPRESSED_IMAGE_BYTES = 900 \* 1024/i, "feedback endpoint caps each compressed image");
requireText(feedbackCreate, /image_paths: imagePaths/i, "feedback endpoint persists all attachment paths");
requireText(appHtml, /multiple\/>/i, "feedback form supports selecting multiple images");
requireText(appHtml, /compressFeedbackImage/i, "client compresses images before upload");
requireText(appHtml, /10 MB/i, "client accepts original images up to 10 MB");
requireText(feedbackCreate, /allowedTypes/i, "feedback Edge Function validates approved categories");
requireText(feedbackCreate, /decodeImage/i, "feedback Edge Function validates image signatures");
requireText(feedbackIdempotency, /add column if not exists idempotency_key uuid/i, "feedback rows store an idempotency key");
requireText(feedbackIdempotency, /create unique index if not exists feedbacks_idempotency_key_uidx/i, "feedback request IDs are uniquely indexed");
requireText(feedbackIdempotency, /on conflict \(idempotency_key\)[\s\S]*?do nothing/i, "duplicate feedback requests do not create a second row");
requireText(feedbackIdempotency, /different feedback payload/i, "reusing a request ID for different content is rejected");
requireText(feedbackCreate, /p_request_id:\s*requestId/i, "feedback endpoint passes the idempotency key to PostgreSQL");
requireText(feedbackCreate, /requestId/i, "feedback endpoint validates the idempotency key");
requireText(appHtml, /nx_feedback_pending_request/i, "client reuses the pending idempotency key after uncertain network outcomes");
const strictRequestIdRegex = "/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i";
if (!appHtml.includes(strictRequestIdRegex) || !feedbackCreate.includes(strictRequestIdRegex)) {
  throw new Error("Feedback request ID validation must use the same strict UUID format in the client and Edge Function");
}
requireText(appHtml, /nxFeedbackSubmitting/i, "client prevents simultaneous duplicate button submissions");
requireText(feedbackCreate, /crypto\.subtle\.digest\("SHA-256"/i, "feedback endpoint hashes the device token before lookup");
forbidText(citizenRegister + citizenUnregister + feedbackCreate, sensitiveLogPattern, "device tokens and push secrets are never logged");

requireText(dispatcher, /nx_snapshot_push_recipients_from_db/i, "dispatcher snapshots recipients in PostgreSQL without loading all subscriptions into memory");
requireText(databaseSnapshot, /10000/i, "database-side recipient snapshot preserves the 10000-device safety ceiling");
requireText(databaseSnapshot, /on conflict \(event_id, subscription_id\) do nothing/i, "database-side recipient snapshot is idempotent");
requireText(databaseSnapshot, /limit 10001/i, "database-side recipient snapshot bounds candidate materialization to 10001 rows");
requireText(databaseSnapshot, /exceeds the 10000-device safety limit/i, "database-side recipient snapshot rejects over-limit events");
requireText(databaseSnapshot, /with candidates as materialized/i, "candidate count and insert share one bounded materialized SQL snapshot");
const feedbackCreatedBranch = extractSqlBranch(
  databaseSnapshot,
  "if v_event_type = 'feedback_created' then",
  "elsif v_event_type = 'announcement_published' then",
  "feedback-created",
);
requireText(feedbackCreatedBranch, /ps[.]audience = 'admin'/i, "feedback-created recipient branch uses admin audience");
requireText(feedbackCreatedBranch, /ps[.]admin_user_id = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid/i, "feedback-created recipient branch uses the approved admin UID");
const announcementBranch = extractSqlBranch(
  databaseSnapshot,
  "elsif v_event_type = 'announcement_published' then",
  "elsif v_event_type in ('feedback_replied', 'feedback_resolved') then",
  "announcement-published",
);
requireText(announcementBranch, /ps[.]audience = 'citizen'/i, "published announcements target citizen subscriptions");
const feedbackResponseBranch = extractSqlBranch(
  databaseSnapshot,
  "elsif v_event_type in ('feedback_replied', 'feedback_resolved') then",
  "else",
  "feedback-response",
);
requireText(feedbackResponseBranch, /public[.]feedback_push_links/i, "feedback response recipients come from linked device records");
requireText(feedbackResponseBranch, /ps[.]audience = 'citizen'/i, "feedback responses target citizen subscriptions");


const snapshotIntegrationTest = fs.readFileSync("scripts/tests/push-migrations-integration.sql", "utf8");
requireText(snapshotIntegrationTest, /snapshot_limit_test/i, "PostgreSQL integration test includes the snapshot overflow case");
if (!snapshotIntegrationTest.includes("from generate_series(1, 10000) as n;")) {
  throw new Error("Snapshot overflow fixture must create exactly 10001 total admin devices");
}
requireText(snapshotIntegrationTest, /partial delivery rows/i, "snapshot overflow test asserts atomic rollback without partial delivery rows");
requireText(dispatcher, /getRetryAfterSeconds\(providerError\)/i, "dispatcher reads provider Retry-After for HTTP 429");
requireText(retryAfterParser, /headers\.get\("retry-after"\)/i, "Retry-After parser reads Headers responses");
requireText(retryAfterParser, /Date\.parse\(trimmed\)/i, "Retry-After parser supports HTTP-date values");
requireText(retryAfterParser, /Number\(trimmed\)/i, "Retry-After parser supports delta-seconds values");

requireText(dispatcher, /p_retry_after_seconds:\s*retryAfterSeconds/i, "dispatcher passes Retry-After to the completion RPC");
requireText(dispatcher, /timeout:\s*10_000/i, "each provider request has a bounded 10-second timeout");
requireText(dispatcher, /MAX_DELIVERIES_PER_SLICE = 25/i, "dispatcher caps recipients per event slice");
requireText(dispatcher, /MAX_SLICE_MS = 45_000/i, "dispatcher caps the time spent on one event slice");
requireText(dispatcher, /MAX_INVOCATION_MS = 90_000/i, "dispatcher reserves headroom below the Edge Function idle timeout");
requireText(dispatcher, /p_exclude_ids:\s*yieldedEventIds/i, "dispatcher avoids reclaiming a yielded event in the same invocation");
requireText(dispatcher, /if \(!jobs\?\.length && yieldedEventIds\.length > 0\)/i, "dispatcher resumes yielded events when no other event is ready");
requireText(dispatcher, /yieldJobLease\(supabase, job\)/i, "dispatcher yields unfinished events without counting them as failures");
requireText(dispatcher, /providerRateLimited = true/i, "dispatcher stops fan-out immediately after HTTP 429");
requireText(dispatcher, /push_outbox_deliveries/i, "dispatcher consults the per-recipient delivery ledger");
requireText(dispatcher, /const DELIVERY_PAGE_SIZE = 500/i, "recipient deliveries are processed in bounded pages");
requireText(dispatcher, /async function skipPendingDeliveries[\s\S]*?\.gt\("id", lastDeliveryId\)[\s\S]*?\.order\("id", \{ ascending: true \}\)[\s\S]*?\.range\(0, DELIVERY_PAGE_SIZE - 1\)/i, "unpublished-announcement skips are also paginated with a stable ID cursor");
requireText(dispatcher, /\.gt\("id", lastDeliveryId\)[\s\S]*?\.order\("id", \{ ascending: true \}\)[\s\S]*?\.range\(0, DELIVERY_PAGE_SIZE - 1\)/i, "recipient delivery pagination uses a stable ID cursor");
requireText(dispatcher, /recordDelivery\(supabase, job, delivery\.id, "delivered"/i, "successful recipient delivery is recorded");
requireText(dispatcher, /status === 404 \|\| status === 410[\s\S]*?is_active: false[\s\S]*?recordDelivery\(supabase, job, delivery\.id, "expired"/i, "permanently expired provider endpoints are deactivated and recorded");
requireText(dispatcher, /Could not deactivate expired endpoint[\s\S]*?recordDelivery\(supabase, job, delivery\.id, "pending"/i, "failed endpoint deactivation remains retryable");
requireText(dispatcher, /nx_record_push_delivery/i, "recipient state changes use the lease-checked RPC");
requireText(dispatcher, /if \(error\) throw new Error\("Announcement record lookup failed", \{ cause: error \}\)/i, "announcement lookup errors remain retryable and preserve transport causes");
requireText(dispatcher, /p_lease_token:\s*job\.lease_token/i, "dispatcher supplies lease token for renewal and completion");
requireText(dispatcher, /nx_renew_push_outbox/i, "dispatcher renews long-running job leases");
forbidText(dispatcher, /rpc\("nx_complete_push_outbox",\s*\{\s*p_id:\s*job\.id,\s*p_success/i, "dispatcher cannot complete without lease token");
requireText(rate, /p_ip_hash !~ '\^\[0-9a-f\]\{64\}\$'/i, "hashed IP validation");
requireText(rls, /drop policy if exists "Dan xem phan anh"/i, "remove public feedback read policy");
requireText(rls, /auth\.uid\(\) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid/gi, "fixed admin UID RLS");
if ((rls.match(/auth\.uid\(\) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid/gi) || []).length < 5) {
  throw new Error("SQL static check failed: expected UID guard on all five admin tables");
}
if (!performance.includes('create policy "Dan xem thong bao cong khai"') ||
    !performance.includes("is_published is true") ||
    !performance.includes("(select auth.uid())")) {
  throw new Error("SQL static check failed: announcement SELECT must preserve published public-read and admin draft-read");
}
requireText(performance, /drop policy if exists "Quan tri toan quyen thong tin chung"/i, "remove public_info admin ALL policy to avoid SELECT overlap");
for (const indexName of [
  "feedback_push_links_subscription_id_idx",
  "push_outbox_announcement_id_idx",
  "push_outbox_feedback_id_idx",
  "push_outbox_recovery_log_event_id_idx",
]) requireText(performance, new RegExp("create index if not exists " + indexName, "i"), "create missing FK index " + indexName);
requireText(performanceContract, /begin read only/i, "RLS and FK contract test is read-only");
requireText(performanceContract, /auth.uid/i, "RLS contract checks auth.uid scalar SELECT");
requireText(performanceContract, /leading-key index/i, "RLS contract checks foreign-key index coverage");
requireText(workflow, /20261224000000_optimize_rls_and_fk_indexes.sql/i, "PostgreSQL CI applies RLS and FK correction migration");
requireText(workflow, /staging-performance-contract.sql/i, "PostgreSQL CI runs the post-migration RLS and FK contract");
requireText(resolution, /feedback_resolved/i, "resolved feedback event");
requireText(resolution, /new\.status = 'Đã xử lý'/i, "resolved transition");
requireText(resolution, /push_outbox_target_chk/i, "event target constraint updated");
requireText(edgeOnly, /drop policy if exists "Dan gui phan anh"/i, "disable direct anonymous feedback insert only in final migration");
forbidText(base + feedbackRpc + feedbackIdempotency + announcement + worker + rate + resolution + recovery + deliveryLedger, /grant\s+all\s+on\s+public\.[a-z_]+\s+to\s+(anon|authenticated)/i, "client role access to private push tables");


requireText(diagnostics, /pg_catalog\.pg_policies/i, "read-only preflight lists every RLS policy");
requireText(diagnostics, /information_schema\.role_table_grants/i, "read-only preflight checks explicit table grants");
requireText(diagnostics, /has_table_privilege\('anon',\s*to_regclass/i, "pre-migration privilege preflight tolerates tables not yet created");
requireText(diagnostics, /pg_catalog\.pg_proc/i, "read-only preflight checks security-definer functions");
requireText(diagnostics, /information_schema\.triggers/i, "read-only preflight checks trigger definitions");
const diagnosticSql = diagnostics.split("\n").map((line) => line.replace(/--.*/, "")).join("\n");
forbidText(diagnosticSql, /^\s*(insert|update|delete|truncate|alter|create|drop|grant|revoke)\b/im, "preflight diagnostic must remain read-only");

requireText(workflow, /20261210_feedback_idempotency_postflight\.sql/i, "PostgreSQL CI executes the idempotency postflight after migrations");
requireText(idempotencyPostflight, /information_schema\.columns[\s\S]*?idempotency_key[\s\S]*?data_type = 'uuid'/i, "post-migration check verifies the feedback idempotency UUID column");
requireText(idempotencyPostflight, /feedbacks_idempotency_key_uidx[\s\S]*?indisunique[\s\S]*?indpred is not null/i, "post-migration check verifies the unique partial idempotency index");
requireText(idempotencyPostflight, /nx_create_feedback_with_push_link[\s\S]*?pronargs = 5[\s\S]*?text, text, text, text, uuid/i, "post-migration check verifies the five-argument feedback RPC");
requireText(idempotencyPostflight, /pronargs = 4/i, "post-migration check detects the legacy four-argument RPC");
requireText(idempotencyPostflight, /raise exception[\s\S]*?Feedback idempotency postflight failed/i, "post-migration contract assertions fail closed when any condition is false");
requireText(idempotencyPostflight, /has_function_privilege\('anon'[\s\S]*?has_function_privilege\('authenticated'[\s\S]*?has_function_privilege\('service_role'/i, "post-migration check verifies RPC execute privileges");
const idempotencyPostflightSql = idempotencyPostflight.split("\n").map((line) => line.replace(/--.*/, "")).join("\n");
requireText(idempotencyPostflightSql, /begin read only/i, "idempotency postflight runs in a read-only transaction");
forbidText(idempotencyPostflightSql, /^\s*(insert|update|delete|truncate|alter|create|drop|grant|revoke)\b/im, "idempotency postflight must remain read-only");

requireText(runtimeAudit, /push_outbox_deliveries/i, "runtime audit inspects per-recipient outcomes");
requireText(runtimeAudit, /prior_error/i, "runtime audit preserves original dead-letter errors");
requireText(runtimeAudit, /lease_expirations/i, "runtime diagnostics distinguish expired worker leases from delivery failures");
requireText(runtimeAudit, /prior_lease_expirations/i, "runtime diagnostics expose prior lease expirations in recovery audit");
requireText(runtimeAudit, /oldest_scheduling_ticket/i, "runtime diagnostics report queue scheduling fairness state");
requireText(fairQueueExplain, /begin read only/i, "fair queue EXPLAIN diagnostics run in a read-only transaction");
requireText(fairQueueExplain, /explain\s+\(analyze,\s*buffers,\s*verbose\)/i, "fair queue diagnostics use EXPLAIN ANALYZE with buffer statistics");
requireText(fairQueueExplain, /push_outbox_fair_claim_idx/i, "fair claim index has a documented plan check");
requireText(fairQueueExplain, /push_outbox_expired_lease_idx/i, "expired lease index has a documented plan check");
requireText(fairQueueExplain, /order by locked_at asc/i, "expired lease plan check orders by indexed lock timestamp");
requireText(fairQueueExplain, /push_outbox_deliveries_pending_cursor_idx/i, "pending delivery cursor index has a documented plan check");
forbidText(fairQueueExplain, /^\s*(?:insert|update|delete|alter|drop|create|grant|revoke)\b/im, "fair queue EXPLAIN diagnostics must not modify data or schema");

requireText(runtimeAudit, /oldest_pending_delivery_age/i, "runtime diagnostics report oldest pending recipient age");
requireText(runtimeAudit, /pending_older_than_15m/i, "runtime diagnostics report stale pending recipient deliveries");
requireText(runtimeAudit, /percentile_cont\(0\.95\)/i, "runtime diagnostics report p95 completed fan-out ledger duration");
requireText(runtimeAudit, /percentile_cont\(0\.99\)/i, "runtime diagnostics report p99 completed fan-out ledger duration");
const concurrencyTest = fs.readFileSync("scripts/tests/push-concurrency.sh", "utf8");
requireText(concurrencyTest, /Concurrent feedback transaction/i, "concurrency test submits feedback records concurrently");
requireText(concurrencyTest, /missing_or_duplicate_outbox/i, "concurrency test verifies exactly one outbox event per feedback");
requireText(concurrencyTest, /nx_check_push_rate_limit/i, "concurrency test exercises atomic rate-limit RPC");
requireText(concurrencyTest, /ALLOWED_COUNT.*!= "5"/i, "concurrency test enforces exact concurrent rate-limit allowance");


const runtimeAuditSql = runtimeAudit.split("\n").map((line) => line.replace(/--.*/, "")).join("\n");
forbidText(runtimeAuditSql, /^\s*(insert|update|delete|truncate|alter|create|drop|grant|revoke)\b/im, "runtime audit must remain read-only");

const testIntegration = fs.readFileSync("scripts/tests/push-migrations-integration.sql", "utf8");

requireText(testIntegration, /feedback_idempotency_test/i, "integration suite verifies duplicate feedback request IDs return one row");
requireText(concurrencyTest, /IDEMPOTENCY_KEY[\s\S]*?IDEMPOTENT_EVENTS/i, "concurrency suite races duplicate feedback requests against one idempotency key");
requireText(testIntegration, /retry_after_test/i, "integration suite verifies Retry-After scheduling");
requireText(testIntegration, /fair_fanout_yield_test/i, "integration suite verifies small events run before a yielded large event resumes");
requireText(testIntegration, /lease_expirations/i, "integration suite verifies worker crash accounting is separate from delivery failures");

requireText(diagnostics, /has_function_privilege\('anon',\s*p\.oid,\s*'EXECUTE'\)/i, "read-only preflight checks effective anonymous RPC execution");
requireText(diagnostics, /has_function_privilege\('authenticated',\s*p\.oid,\s*'EXECUTE'\)/i, "read-only preflight checks effective authenticated RPC execution");
requireText(diagnostics, /has_table_privilege\('authenticated',\s*to_regclass/i, "read-only preflight checks effective authenticated table access");
requireText(read("20261210000000_web_push_tables.sql"), /revoke all on function public\.nx_validate_feedback_push_link\(\) from public, anon, authenticated/i, "trigger validation function is not directly executable by clients");
requireText(read("20261210000000_web_push_tables.sql"), /revoke all on function public\.nx_enqueue_feedback_created\(\) from public, anon, authenticated/i, "feedback trigger function is not directly executable by clients");
requireText(read("20261210000000_web_push_tables.sql"), /revoke all on function public\.nx_enqueue_feedback_replied\(\) from public, anon, authenticated/i, "feedback reply trigger function is not directly executable by clients");
requireText(announcement, /revoke all on function public\.nx_enqueue_announcement_published\(\) from public, anon, authenticated/i, "announcement trigger function is not directly executable by clients");
requireText(testIntegration, /effective_acl_test/i, "integration suite checks effective table and RPC privileges");
requireText(testIntegration, /owner_role\.rolsuper or owner_role\.rolbypassrls/i, "SECURITY DEFINER owner must be privileged to bypass protected-table RLS");
requireText(testIntegration, /setting = 'search_path=""'/i, "SECURITY DEFINER functions must pin an empty search_path");
requireText(testIntegration, /p\.prosecdef/i, "integration suite verifies protected functions are SECURITY DEFINER");



requireText(auditLogsImmutable, /FOR SELECT TO authenticated/i, "audit log administrator policy is SELECT-only");
requireText(auditWriter, /createClient\(url,serviceKey/i, "audit-write uses the service role client");
requireText(auditWriter, /from\("audit_logs"\)\.insert\(row\)/i, "audit-write retains its INSERT path");
requireText(auditWriter, /from\("audit_logs"\)[\s\S]*?select\([\s\S]*?\.eq\("id",input\.event_id\)/i, "audit-write retains its duplicate-event SELECT path");
requireText(auditLogsImmutable, /GRANT SELECT, INSERT ON TABLE public\.audit_logs TO service_role/i, "audit-write service role retains only SELECT and INSERT");
requireText(auditLogsImmutable, /REVOKE ALL PRIVILEGES ON TABLE public\.audit_logs[\s\S]*?FROM PUBLIC, anon, authenticated, service_role/i, "audit log application privileges are reset before narrow grants");
requireText(auditLogsImmutable, /BEFORE UPDATE OR DELETE ON public\.audit_logs/i, "audit log row mutations are blocked by a trigger");
requireText(auditLogsImmutable, /BEFORE TRUNCATE ON public\.audit_logs/i, "audit log truncation is blocked by a statement trigger");
requireText(auditLogsImmutable, /ERRCODE = '55000'/i, "append-only trigger fails with a stable SQLSTATE");
requireText(workflow, /20261227000000_audit_logs_immutable\.sql/i, "PostgreSQL CI applies the audit immutability migration");
requireText(feedbackAdminAtomic, /create or replace function public\.nx_admin_feedback_mutation/i, "atomic feedback administrator RPC exists");
requireText(feedbackAdminAtomic, /security definer[\s\S]*?set search_path = ''/i, "atomic feedback RPC pins an empty search_path");
requireText(feedbackAdminAtomic, /p_actor_user_id is distinct from '2f555bd7-d87e-4f02-9ac4-553745e5ba3b'::uuid/i, "atomic feedback RPC enforces the fixed administrator UID");
requireText(feedbackAdminAtomic, /revoke all privileges on function[\s\S]*?from public, anon, authenticated, service_role/i, "atomic feedback RPC revokes default execution grants");
requireText(feedbackAdminAtomic, /grant execute on function[\s\S]*?to service_role/i, "atomic feedback RPC grants execution only to service_role");
requireText(diagnostics, /nx_admin_feedback_mutation/i, "read-only preflight includes the atomic feedback RPC");
requireText(workflow, /20261228000000_feedback_admin_atomic_audit\.sql/i, "PostgreSQL CI applies the atomic feedback audit migration");
requireText(feedbackAttachmentCleanup, /create table public\.feedback_attachment_cleanup_jobs/i, "durable feedback attachment cleanup queue exists");
requireText(feedbackAttachmentCleanup, /before delete on public\.feedbacks/i, "attachment paths are captured transactionally before feedback deletion");
requireText(feedbackAttachmentCleanup, /security definer[\s\S]*?set search_path=''/i, "attachment cleanup RPCs pin an empty search_path");
requireText(feedbackAttachmentCleanup, /revoke all privileges on function[\s\S]*?from public,anon,authenticated,service_role/i, "attachment cleanup RPCs revoke default execute grants");
requireText(feedbackAttachmentCleanup, /grant execute on function[\s\S]*?to service_role/i, "attachment cleanup RPCs grant execute only to service_role");
requireText(workflow, /20261229000000_feedback_attachment_cleanup_recovery\.sql/i, "PostgreSQL CI applies the durable attachment cleanup migration");
requireText(workflow, /feedback-admin-atomic-audit\.sql/i, "PostgreSQL CI exercises attachment cleanup retry state transitions");
requireText(workflow, /feedback-admin-atomic-audit\.sql/i, "PostgreSQL CI executes atomic feedback audit rollback tests");
requireText(workflow, /audit-logs-immutability\.sql/i, "PostgreSQL CI runs audit immutability and service-role write tests");

console.log("Push SQL static checks passed. This is text/structure validation only; it does not parse SQL or execute migrations.");
