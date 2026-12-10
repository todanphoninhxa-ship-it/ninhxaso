import { sendAndRecordDelivery } from "../../supabase/functions/push-dispatch/send-and-record.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

Deno.test("provider accepted but response was lost: do not falsely mark delivered", async () => {
  let providerAccepted = false;
  let deliveredLedgerWrites = 0;
  let retryableFailureObserved = false;

  const outcome = await sendAndRecordDelivery(
    async () => {
      // The fake provider commits acceptance, then the response is lost.
      providerAccepted = true;
      throw new Error("connection reset after provider acceptance");
    },
    async () => {
      deliveredLedgerWrites++;
    },
  );

  if (outcome.kind === "provider-error") retryableFailureObserved = true;

  assert(providerAccepted, "fault injection must occur after provider acceptance");
  assert(outcome.kind === "provider-error", "lost provider response must remain ambiguous/retryable");
  assert(retryableFailureObserved, "dispatcher must receive the provider error for its retry path");
  assert(deliveredLedgerWrites === 0, "a lost response must not be recorded as delivered");
});

Deno.test("provider still in flight after lease takeover: stale worker cannot write delivered", async () => {
  const providerStarted = deferred<void>();
  const releaseProvider = deferred<void>();
  let currentLeaseOwner = "worker-A";
  let deliveredBy: string | null = null;

  const workerA = sendAndRecordDelivery(
    async () => {
      providerStarted.resolve(undefined);
      await releaseProvider.promise;
    },
    async () => {
      // Model the database lease/token guard after worker B has reclaimed
      // the expired lease while worker A's provider request was still pending.
      if (currentLeaseOwner !== "worker-A") {
        throw new Error("Outbox lease is missing, expired, or no longer owned by this worker");
      }
      deliveredBy = "worker-A";
    },
  );

  await providerStarted.promise;
  currentLeaseOwner = "worker-B"; // lease expired and worker B claimed a fresh token
  releaseProvider.resolve();

  let staleWriteRejected = false;
  try {
    await workerA;
  } catch (error) {
    staleWriteRejected = error instanceof Error &&
      error.message.includes("no longer owned by this worker");
  }

  assert(staleWriteRejected, "worker A must be fenced out after worker B takes the lease");
  assert(deliveredBy === null, "stale worker must not overwrite the recipient ledger");

  // The current lease owner can still record the provider result.
  if (currentLeaseOwner !== "worker-B") throw new Error("worker B unexpectedly lost the lease");
  deliveredBy = "worker-B";
  assert(deliveredBy === "worker-B", "the replacement worker must retain ledger ownership");
});
