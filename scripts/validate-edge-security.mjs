import fs from "node:fs";

const files = {
  feedback: "supabase/functions/feedback-create/index.ts",
  feedbackAttachment: "supabase/functions/feedback-attachment/index.ts",
  citizenRegister: "supabase/functions/push-register-citizen/index.ts",
  adminRegister: "supabase/functions/push-register-admin/index.ts",
  citizenUnregister: "supabase/functions/push-unregister-citizen/index.ts",
  adminUnregister: "supabase/functions/push-unregister-admin/index.ts",
  dispatcher: "supabase/functions/push-dispatch/index.ts",
};
const source = Object.fromEntries(
  Object.entries(files).map(([key, path]) => [key, fs.readFileSync(path, "utf8")]),
);
const appHtml = fs.readFileSync("index.html", "utf8");
const fail = (message) => { throw new Error(message); };

for (const [key, code] of Object.entries(source)) {
  if (!code.includes('req.method !== "POST"')) fail(`${key}: POST-only method guard missing`);
  if (/Access-Control-Allow-Origin["']?\s*:\s*["']\*["']/.test(code)) fail(`${key}: wildcard CORS is forbidden`);
  if (/console\.(?:log|warn|error)\s*\(/.test(code)) fail(`${key}: avoid logging request data or secrets`);
}

for (const key of ["feedback", "feedbackAttachment", "citizenRegister", "adminRegister", "citizenUnregister", "adminUnregister"]) {
  const code = source[key];
  if (!code.includes('req.method === "OPTIONS"')) fail(`${key}: OPTIONS preflight handler missing`);
  if (!code.includes('req.headers.get("origin") !== allowedOrigin')) fail(`${key}: exact Origin allow-list check missing`);
  if (!code.includes('"Access-Control-Allow-Origin": allowedOrigin')) fail(`${key}: response must echo only configured allowed origin`);
}

for (const key of ["adminRegister", "adminUnregister"]) {
  const code = source[key];
  if (!code.includes('authorization.startsWith("Bearer ")')) fail(`${key}: Bearer token check missing`);
  if (!code.includes("auth.getUser()") || !/\w+\.user\?\.id !== ADMIN_UID/.test(code)) {
    fail(`${key}: server-side Supabase user verification and fixed admin UID check required`);
  }
}
for (const key of ["adminRegister", "adminUnregister"]) {
  const code = source[key];
  if (!code.includes("ADMIN_UID_BY_PROJECT") ||
      !code.includes("myxzhantovuukuxqldah") ||
      !code.includes("pvjailftlbtmwbtkxovg")) {
    fail(key + ": admin UID must be selected from the explicit Staging/Production project map");
  }
}


for (const key of ["feedback", "citizenRegister", "adminRegister", "citizenUnregister"]) {
  if (!source[key].includes("checkRateLimit(")) fail(`${key}: rate-limit check missing`);
}

const financeFeedbackLabels = [
  "Tài chính · Khoản thu", "Tài chính · Khoản chi", "Tài chính · Miễn giảm",
  "Tài chính · Công khai báo cáo", "Tài chính · Số dư quỹ", "Tài chính · Chứng từ",
  "Tài chính · Khác",
];
// The UI groups the seven approved full labels under the main "Tài chính" option group.
if (!financeFeedbackLabels.every((label) => appHtml.includes(label)) ||
    !appHtml.includes('optgroup label="Tài chính"') ||
    !appHtml.includes("financeTopics.map(value =>")) {
  fail("shared feedback form must expose the seven approved finance sublabels under Tài chính");
}
for (const label of financeFeedbackLabels) {
  if (!source.feedback.includes(label)) {
    fail("server validation must include approved finance label: " + label);
  }
}
const attachment = source.feedbackAttachment;
if (!attachment.includes('req.headers.get("origin") !== allowedOrigin') ||
    !attachment.includes('req.method === "OPTIONS"') ||
    !attachment.includes('checkLimit(db, req, "access", 20)') ||
    attachment.indexOf('checkLimit(db, req, "access", 20)') > attachment.indexOf("const feedback = await getCitizenFeedback(db, accessCode)")) {
  fail("feedback attachment: exact origin, preflight, and rate-limit-before-secret validation are required");
}
if (!attachment.includes("auth.getUser(token)") ||
    !attachment.includes('data?.user?.id === ADMIN_UID') ||
    !attachment.includes("createSignedUploadUrl") ||
    !attachment.includes("createSignedUrl") ||
    !attachment.includes("feedback-attachments")) {
  fail("feedback attachment: server-side admin verification and private signed storage access are required");
}
if (!attachment.includes("signatureOk(fileBytes, ext)") ||
    !attachment.includes("blob.size !== Number(row.size_bytes)") ||
    !attachment.includes("MAX_BYTES = 10 * 1024 * 1024")) {
  fail("feedback attachment: size and file-signature validation are required");
}


for (const key of ["feedback", "citizenRegister", "adminRegister", "citizenUnregister"]) {
  const code = source[key];
  if (!code.includes('forwarded.split(",", 1)[0]?.trim()')) {
    fail(`${key}: use the documented first X-Forwarded-For entry for client IP`);
  }
  if (code.includes('req.headers.get("x-real-ip")')) {
    fail(`${key}: do not use an unverified x-real-ip fallback`);
  }
}

if (!source.feedback.includes("nx_create_feedback_with_push_link")) fail("feedback: feedback must use atomic server-side RPC");
if (/\.from\(["']feedbacks["']\)\.insert/.test(source.feedback)) fail("feedback: direct client-style feedback insert is forbidden");
if (!source.citizenRegister.includes("crypto.getRandomValues") ||
    !source.citizenRegister.includes('crypto.subtle.digest("SHA-256"')) {
  fail("citizen registration: device ownership token must be random and stored as a hash");
}
if (!source.citizenUnregister.includes("/^[a-f0-9]{64}$/i") ||
    !source.citizenUnregister.includes('.eq("audience", "citizen")')) {
  fail("citizen unregistration: require a valid device token and restrict update to citizen audience");
}
if (!source.adminUnregister.includes('.eq("audience", "admin").eq("admin_user_id", ADMIN_UID)')) {
  fail("admin unregistration: update must be restricted to the approved admin subscription");
}

const dispatcher = source.dispatcher;
if (!dispatcher.includes('Deno.env.get("NX_PUSH_DISPATCH_SECRET")') ||
    !dispatcher.includes('req.headers.get("x-nx-push-secret")') ||
    !dispatcher.includes("expectedSecret.length < 32") ||
    !dispatcher.includes("crypto.subtle.digest(") ||
    !dispatcher.includes("diff |= av[i] ^ bv[i]")) {
  fail("dispatcher: strong server secret and constant-time digest comparison required");
}
if (!dispatcher.includes('Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")') ||
    !dispatcher.includes('Deno.env.get("VAPID_PRIVATE_KEY")')) {
  fail("dispatcher: server-only Supabase and VAPID credentials must be configured");
}
if (!/supabase\.rpc\("nx_claim_push_outbox",\s*\{\s*p_limit:\s*1,\s*p_exclude_ids:\s*yieldedEventIds,?\s*\}\)/.test(dispatcher)) {
  fail("dispatcher: claim one event and exclude events already yielded in this invocation");
}
if (!dispatcher.includes("if (!jobs?.length && yieldedEventIds.length > 0)")) {
  fail("dispatcher: resume yielded event when no other queued event is ready");
}
if (!dispatcher.includes('supabase.rpc("nx_yield_push_outbox"') ||
    !dispatcher.includes("MAX_DELIVERIES_PER_SLICE = 25") ||
    !dispatcher.includes("MAX_INVOCATION_MS = 90_000")) {
  fail("dispatcher: bounded resumable fan-out slices are required");
}
if (!dispatcher.includes("await renewJobLease(supabase, job)") ||
    !dispatcher.includes("await recordDelivery(supabase, job")) {
  fail("dispatcher: lease renewal and delivery ledger writes are mandatory");
}

console.log("Six Edge Function security invariants passed (static source checks only).");
