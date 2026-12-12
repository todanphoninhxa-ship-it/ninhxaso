import fs from "node:fs";

const functions = [
  "feedback-create",
  "feedback-attachment",
  "push-register-citizen",
  "push-register-admin",
  "push-unregister-citizen",
  "push-unregister-admin",
];

for (const name of functions) {
  const path = `supabase/functions/${name}/index.ts`;
  const source = fs.readFileSync(path, "utf8");
  if (!source.includes('Deno.env.get("NX_ALLOWED_ORIGIN")')) {
    throw new Error(`CORS origin must be environment-configurable: ${path}`);
  }
  const hasKnownFallback =
    source.includes('"https://todanphoninhxa-ship-it.github.io"') ||
    source.includes('"https://ninhxaso-staging.vercel.app"');
  if (!hasKnownFallback) {
    throw new Error(`Known exact production or staging origin fallback is missing: ${path}`);
  }
  if (source.includes('"Access-Control-Allow-Origin": "*"') ||
      source.includes('"Access-Control-Allow-Origin", "*"')) {
    throw new Error(`Wildcard CORS origin is forbidden: ${path}`);
  }
}

console.log("Edge Function CORS origin checks passed. Configure NX_ALLOWED_ORIGIN separately for staging and production.");
