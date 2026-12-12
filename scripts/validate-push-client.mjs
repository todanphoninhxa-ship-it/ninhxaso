import fs from "node:fs";

const html = fs.readFileSync("index.html", "utf8");
function requireText(pattern, label) {
  if (!pattern.test(html)) throw new Error(`Push client check failed: ${label}`);
}
function forbidText(pattern, label) {
  if (pattern.test(html)) throw new Error(`Push client check failed: ${label}`);
}

// Keep the client feature fail-closed until real staging approval.
requireText(/const PUSH_CLIENT_ENABLED = false;/, "client push feature flag remains disabled");
requireText(/const PUSH_VAPID_PUBLIC_KEY = '';|const PUSH_VAPID_PUBLIC_KEY = "";/, "no staging VAPID public key is embedded yet");
requireText(/function pushClientReady\(\)[\s\S]*?PUSH_CLIENT_ENABLED && !!PUSH_VAPID_PUBLIC_KEY/, "push controls require explicit enablement and a configured VAPID key");
requireText(/PUSH_CLIENT_ENABLED && !!PUSH_VAPID_PUBLIC_KEY && !!sb/, "push controls also require an initialized Supabase client");
requireText(/await syncAllData\(\);\s*(?:if \(isAdmin\(\)\) await initializeWorkDrafts\(\);\s*)?renderPushControls\(\);/, "push controls refresh after initial Supabase synchronization and any admin draft initialization");
requireText(/if \(citizenEnable\) citizenEnable\.disabled = !ready;/, "citizen opt-in is disabled while client is not ready");
requireText(/if \(adminEnable\) adminEnable\.disabled = !ready \|\| !isAdmin\(\);/, "admin opt-in requires both readiness and admin identity");
const citizenPushEnable = html.match(/<button\\b[^>]*id="citizenPushEnableBtn"[^>]*>/i);
if (citizenPushEnable && !/\\bdisabled(?:\\s|>|$)/i.test(citizenPushEnable[0])) {
  throw new Error("Citizen push opt-in control must be absent or disabled by default");
}
const adminPushControl = html.match(/<button\b[^>]*id="adminPushEnableBtn"[^>]*>/i);
if (adminPushControl && !/\bdisabled(?:\s|>|$)/i.test(adminPushControl[0])) {
  throw new Error("Push client check failed: admin opt-in must be absent or disabled by default");
}

// Permission prompts and subscription creation must remain inside an explicit user action.
requireText(/async function requestPushPermissionFromUserAction\([\s\S]*?Notification\.requestPermission\(\)[\s\S]*?pushManager\.subscribe\(/, "permission and subscribe flow is user-triggered");
const permissionCalls = html.match(/Notification\.requestPermission\(/g) || [];
if (permissionCalls.length !== 1) throw new Error("Push client check failed: permission may only be requested in one user-action flow");
const subscribeCalls = html.match(/pushManager\.subscribe\(/g) || [];
if (subscribeCalls.length !== 1) throw new Error("Push client check failed: browser subscription may only be created in the guarded flow");
requireText(/iPhone\/iPad[\s\S]*?Màn hình chính/, "iOS Home Screen installation requirement is checked");
requireText(/if \(result\.created\) newlyCreatedSubscription = subscription;[\s\S]*?if \(newlyCreatedSubscription\) await newlyCreatedSubscription\.unsubscribe\(\)/, "new browser subscription is cleaned up if server registration fails");
requireText(/functions\.invoke\('push-register-citizen'/, "citizen registration uses the protected Edge Function");
requireText(/functions\.invoke\('push-unregister-citizen'/, "citizen unsubscribe uses the protected Edge Function");
requireText(/functions\.invoke\('push-register-admin'/, "admin registration uses the protected Edge Function");
requireText(/functions\.invoke\('push-unregister-admin'/, "admin unsubscribe uses the protected Edge Function");

// Page load may register the service worker, but must never prompt or subscribe.
const startup = html.slice(html.lastIndexOf("window.addEventListener('DOMContentLoaded'"));
forbidTextIn(startup, /Notification\.requestPermission\(|pushManager\.subscribe\(/, "page load does not request permission or create a subscription");
function forbidTextIn(source, pattern, label) {
  if (pattern.test(source)) throw new Error(`Push client check failed: ${label}`);
}

console.log("Push client guard checks passed. Feature remains disabled pending staging verification.");
