// Isolated provider/ledger boundary for deterministic fault-injection tests.
// A provider timeout can happen after remote acceptance; only a resolved provider
// response permits the local ledger to be marked delivered.
export type PushDeliveryAttempt =
  | { kind: "accepted" }
  | { kind: "provider-error"; error: unknown };

export async function sendAndRecordDelivery(
  send: () => Promise<unknown>,
  recordDelivered: () => Promise<void>,
): Promise<PushDeliveryAttempt> {
  try {
    await send();
  } catch (error) {
    return { kind: "provider-error", error };
  }

  // Deliberately outside the provider try/catch: a database/lease failure must
  // never be misclassified as a provider failure or silently retried as one.
  await recordDelivered();
  return { kind: "accepted" };
}
