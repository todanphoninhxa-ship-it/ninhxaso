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
const pushControlsRefreshPattern = /await syncAllData\(\);\s*(?:if\s*\(isAdmin\(\)\)\s*await initializeWorkDrafts\(\);\s*)?renderPushControls\(\);/;

function verifyPushControlsRefreshPattern() {
  const cases = [
    {
      name: "actual initialization sequence with admin draft restore",
      source: "await syncAllData();\nif (isAdmin()) await initializeWorkDrafts();\nrenderPushControls();",
      expected: true,
    },
    {
      name: "initialization sequence without draft restore",
      source: "await syncAllData();\nrenderPushControls();",
      expected: true,
    },
    {
      name: "refresh before initial synchronization is rejected",
      source: "renderPushControls();\nawait syncAllData();",
      expected: false,
    },
    {
      name: "missing refresh after synchronization is rejected",
      source: "await syncAllData();\nrenderAll();",
      expected: false,
    },
  ];

  for (const testCase of cases) {
    if (pushControlsRefreshPattern.test(testCase.source) !== testCase.expected) {
      throw new Error("Push client check self-test failed: " + testCase.name);
    }
  }
}

verifyPushControlsRefreshPattern();
requireText(pushControlsRefreshPattern, "push controls refresh after initial Supabase synchronization");
requireText(/if \(citizenEnable\) citizenEnable\.disabled = !ready;/, "citizen opt-in is disabled while client is not ready");
requireText(/if \(adminEnable\) adminEnable\.disabled = !ready \|\| !isAdmin\(\);/, "admin opt-in requires both readiness and admin identity");
const citizenPushControlIdPattern = /id\s*=\s*["']citizenPush(?:Enable|Disable)Btn["']/i;

function verifyCitizenPushControlsRemainAbsent() {
  const cases = [
    { name: "no citizen push controls are present", source: '<section id="citizenPushStatus"></section>', expected: false },
    { name: "citizen enable control is detected", source: '<button id="citizenPushEnableBtn" disabled></button>', expected: true },
    { name: "citizen disable control is detected", source: '<button id="citizenPushDisableBtn" disabled></button>', expected: true },
  ];

  for (const testCase of cases) {
    if (citizenPushControlIdPattern.test(testCase.source) !== testCase.expected) {
      throw new Error("Push client check self-test failed: " + testCase.name);
    }
  }
}

verifyCitizenPushControlsRemainAbsent();
forbidText(citizenPushControlIdPattern, "citizen push enable/disable controls remain absent while the feature is disabled");
requireText(/id="adminPushEnableBtn"[^>]*disabled/, "admin opt-in starts disabled");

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
