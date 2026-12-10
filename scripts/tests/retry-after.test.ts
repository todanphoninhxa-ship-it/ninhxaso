import { getRetryAfterSeconds } from "../../supabase/functions/push-dispatch/retry-after.ts";

function assertEquals<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, received ${String(actual)}`);
  }
}

Deno.test("Retry-After parses delta seconds and rounds up", () => {
  assertEquals(getRetryAfterSeconds({ headers: { "retry-after": "120" } }, 0), 120, "integer seconds");
  assertEquals(getRetryAfterSeconds({ headers: { "Retry-After": "1.2" } }, 0), 2, "fractional seconds");
});

Deno.test("Retry-After parses HTTP dates against the supplied clock", () => {
  const now = Date.parse("2026-12-10T00:00:00.000Z");
  const future = new Date(now + 120_000).toUTCString();
  const past = new Date(now - 30_000).toUTCString();
  assertEquals(getRetryAfterSeconds({ headers: { "Retry-After": future } }, now), 120, "future HTTP date");
  assertEquals(getRetryAfterSeconds({ headers: { "Retry-After": past } }, now), 0, "past HTTP date");
});

Deno.test("Retry-After accepts Headers and clamps provider values", () => {
  assertEquals(getRetryAfterSeconds({ headers: new Headers({ "Retry-After": "45" }) }, 0), 45, "Headers object");
  assertEquals(getRetryAfterSeconds({ headers: { "retry-after": "3000000" } }, 0), 2_592_000, "maximum delay");
});

Deno.test("Retry-After rejects absent, malformed and negative values", () => {
  assertEquals(getRetryAfterSeconds({}, 0), null, "missing header");
  assertEquals(getRetryAfterSeconds({ headers: { "retry-after": "not-a-date" } }, 0), null, "malformed value");
  assertEquals(getRetryAfterSeconds({ headers: { "retry-after": "-1" } }, 0), null, "negative seconds");
});
