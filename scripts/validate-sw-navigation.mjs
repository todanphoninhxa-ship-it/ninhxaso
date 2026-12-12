import fs from "node:fs";

const sw = fs.readFileSync("sw.js", "utf8");
function requireText(pattern, label) {
  if (!pattern.test(sw)) throw new Error("Service Worker navigation check failed: " + label);
}

requireText(/e\.request\.mode === 'navigate'/, "navigation requests are handled explicitly");
requireText(/requestUrl\.origin === scopeUrl\.origin/, "navigation fallback is restricted to the app origin");
requireText(/requestUrl\.pathname === scopeUrl\.pathname/, "root app path is recognized for offline deep links");
requireText(/requestUrl\.pathname === appShellUrl\.pathname/, "index.html app-shell path remains supported");
requireText(/caches\.match\(appShellUrl\.href\)/, "deep links fall back to the cached app shell");
requireText(/CACHE_NAME = 'ninhxaso-v1\.\d+'/, "cache version follows the current v1 naming convention");

console.log("Service Worker root/deep-link navigation checks passed.");
