import fs from "node:fs";
import path from "node:path";

const migrations = [
  "20261210_web_push_tables.sql",
  "20261211_feedback_push_atomic_rpc.sql",
  "20261212_announcement_push_events.sql",
  "20261213_web_push_worker_rpc.sql",
  "20261214_push_rate_limits.sql",
  "20261215000000_secure_rls_admin_uid.sql",
  "20261216000000_feedback_resolution_push.sql",
  "20261217000000_feedback_edge_only.sql",
];

const versions = migrations.map((file) => file.match(/^([0-9]+)_/)?.[1]);
if (versions.some((version) => !version) || new Set(versions).size !== versions.length) {
  throw new Error("SQL migration versions must be present and unique");
}
if (versions.some((version, index) => index > 0 && BigInt(version) <= BigInt(versions[index - 1]))) {
  throw new Error("SQL migrations are not listed in strictly increasing version order");
}

const root = "supabase/migrations";
for (const file of migrations) {
  if (!fs.existsSync(path.join(root, file))) throw new Error(`Missing required migration: ${file}`);
}

const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const base = read("20261210_web_push_tables.sql");
const feedbackRpc = read("20261211_feedback_push_atomic_rpc.sql");
const announcement = read("20261212_announcement_push_events.sql");
const worker = read("20261213_web_push_worker_rpc.sql");
const rate = read("20261214_push_rate_limits.sql");
const rls = read("20261215000000_secure_rls_admin_uid.sql");
const resolution = read("20261216000000_feedback_resolution_push.sql");
const edgeOnly = read("20261217000000_feedback_edge_only.sql");

function requireText(source, pattern, label) {
  if (!pattern.test(source)) throw new Error(`SQL static check failed: ${label}`);
}
function forbidText(source, pattern, label) {
  if (pattern.test(source)) throw new Error(`Unsafe SQL pattern found: ${label}`);
}

// Push data is private to service_role; client roles must not receive table grants.
for (const [name, sql] of [["base", base], ["rate limits", rate]]) {
  requireText(sql, /enable row level security/i, `${name}: RLS enabled`);
  requireText(sql, /revoke all on public\.[a-z_]+ from anon, authenticated/gi, `${name}: revoke client table access`);
  requireText(sql, /grant all on public\.[a-z_]+ to service_role/gi, `${name}: service role access`);
}
for (const [name, sql] of [["feedback RPC", feedbackRpc], ["worker RPC", worker], ["rate RPC", rate]]) {
  requireText(sql, /security definer[\s\S]*?set search_path = ''/i, `${name}: hardened definer search path`);
  requireText(sql, /auth\.role\(\)[\s\S]{0,100}service_role required/i, `${name}: service role guard`);
  requireText(sql, /revoke all on function[\s\S]*?from public, anon, authenticated/i, `${name}: revoke function execution`);
  requireText(sql, /grant execute on function[\s\S]*?to service_role/i, `${name}: grant service role execution`);
}
requireText(base, /audience = 'admin'[\s\S]*?admin_user_id = '96770e00-51d0-494e-91f9-12d2f2dd58fa'/i, "fixed admin ownership");
requireText(base, /audience = 'citizen'[\s\S]*?device_token_hash is not null/i, "citizen token hash ownership");
requireText(feedbackRpc, /length\(trim\(p_content\)\) < 5[\s\S]*?length\(p_content\) > 2000/i, "feedback content bounds");
requireText(announcement, /announcement_published/i, "announcement event");
requireText(worker, /for update skip locked/i, "concurrent worker claim locking");
requireText(worker, /attempts < 12/i, "worker retry ceiling");
requireText(rate, /p_ip_hash !~ '\^\[0-9a-f\]\{64\}\$'/i, "hashed IP validation");
requireText(rls, /drop policy if exists "Dan xem phan anh"/i, "remove public feedback read policy");
requireText(rls, /auth\.uid\(\) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid/gi, "fixed admin UID RLS");
if ((rls.match(/auth\.uid\(\) = '96770e00-51d0-494e-91f9-12d2f2dd58fa'::uuid/gi) || []).length < 5) {
  throw new Error("SQL static check failed: expected UID guard on all five admin tables");
}
requireText(resolution, /feedback_resolved/i, "resolved feedback event");
requireText(resolution, /new\.status = 'Đã xử lý'/i, "resolved transition");
requireText(resolution, /push_outbox_target_chk/i, "event target constraint updated");
requireText(edgeOnly, /drop policy if exists "Dan gui phan anh"/i, "disable direct anonymous feedback insert only in final migration");
forbidText(base + feedbackRpc + announcement + worker + rate + resolution, /grant\s+all\s+on\s+public\.[a-z_]+\s+to\s+(anon|authenticated)/i, "client role access to private push tables");

console.log("Push SQL static checks passed. This is text/structure validation only; it does not parse SQL or execute migrations.");
