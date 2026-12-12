import fs from "node:fs";

const expectedFallbacks = new Map([
  ["feedback-create", "https://ninhxaso-staging.vercel.app"],
  ["push-register-citizen", "https://todanphoninhxa-ship-it.github.io"],
  ["push-register-admin", "https://todanphoninhxa-ship-it.github.io"],
  ["push-unregister-citizen", "https://todanphoninhxa-ship-it.github.io"],
  ["push-unregister-admin", "https://todanphoninhxa-ship-it.github.io"],
]);

for (const [name, expectedFallback] of expectedFallbacks) {
  const path = `supabase/functions/${name}/index.ts`;
  const source = fs.readFileSync(path, "utf8");

  const originConfig = source.match(
    /const\s+allowedOrigin\s*=\s*Deno\.env\.get\("NX_ALLOWED_ORIGIN"\)\s*\|\|\s*"([^"]+)";/
  );
  if (!originConfig) {
    throw new Error(`CORS origin must be environment-configurable: ${path}`);
  }

  if (originConfig[1] !== expectedFallback) {
    throw new Error(`Unexpected CORS fallback origin: ${path}`);
  }

  if (!/"Access-Control-Allow-Origin"\s*:\s*allowedOrigin/.test(source)) {
    throw new Error(`CORS response must use the configured origin: ${path}`);
  }

  if (!/req\.headers\.get\("origin"\)\s*!==\s*allowedOrigin/.test(source)) {
    throw new Error(`POST requests must validate the exact Origin: ${path}`);
  }

  if (!/"Access-Control-Allow-Methods"\s*:\s*"POST, OPTIONS"/.test(source)) {
    throw new Error(`Unexpected CORS methods: ${path}`);
  }

  if (source.includes('"Access-Control-Allow-Origin": "*"') ||
      source.includes('"Access-Control-Allow-Origin", "*"')) {
    throw new Error(`Wildcard CORS origin is forbidden: ${path}`);
  }
}

console.log("Edge Function CORS origin checks passed. Configure NX_ALLOWED_ORIGIN separately for staging and production.");
