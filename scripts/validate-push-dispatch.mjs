import fs from "node:fs";

const source = fs.readFileSync("supabase/functions/push-dispatch/index.ts", "utf8");

if (!source.includes('supabase.rpc("nx_claim_push_outbox", { p_limit: 1 })')) {
  throw new Error("Dispatcher must claim one event immediately before processing it");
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
if (!source.includes("const DELIVERY_PAGE_SIZE = 500")) {
  throw new Error("Recipient delivery pagination must remain bounded at 500 rows");
}

console.log("Push dispatcher single-claim, bounded batch, lease renewal and delivery ledger checks passed.");
