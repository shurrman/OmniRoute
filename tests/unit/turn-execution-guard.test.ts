import test from "node:test";
import assert from "node:assert/strict";
import {
  acquireTurnExecution,
  acquireTurnExecutionWithWait,
  clearTurnExecutionsForTesting,
  createTurnInProgressResult,
  getTurnExecutionSnapshot,
} from "../../open-sse/handlers/chatCore/turnExecutionGuard.ts";
import { runWithTurnExecutionOwnership } from "../../open-sse/handlers/chatCore/turnExecutionContext.ts";

test.afterEach(() => {
  clearTurnExecutionsForTesting();
});

test("turn execution guard rejects a concurrent duplicate and reports its retry count", () => {
  const first = acquireTurnExecution("turn-guard-key");
  const duplicate = acquireTurnExecution("turn-guard-key");

  assert.equal(first.acquired, true);
  assert.equal(duplicate.acquired, false);
  assert.equal(duplicate.retryCount, 1);
  const snapshot = getTurnExecutionSnapshot("turn-guard-key");
  assert.equal(snapshot?.retryCount, 1);
  assert.ok(
    snapshot && snapshot.ageMs >= 0 && snapshot.ageMs < 1000,
    `unexpected ageMs: ${snapshot?.ageMs}`
  );

  first.release();
  const next = acquireTurnExecution("turn-guard-key");
  assert.equal(next.acquired, true);
  next.release();
});

test("turn execution guard release is idempotent", () => {
  const first = acquireTurnExecution("turn-guard-release");
  assert.equal(first.acquired, true);

  first.release();
  first.release();

  const next = acquireTurnExecution("turn-guard-release");
  assert.equal(next.acquired, true);
  next.release();
});

test("turn execution guard bypasses missing idempotency keys", () => {
  const first = acquireTurnExecution(null);
  const second = acquireTurnExecution(null);

  assert.equal(first.acquired, true);
  assert.equal(second.acquired, true);
  first.release();
  second.release();
});

test("request re-entry reuses its slot without releasing it for foreign callers", async () => {
  let releaseOwner: (() => void) | undefined;
  await runWithTurnExecutionOwnership(async () => {
    const owner = acquireTurnExecution("owned");
    releaseOwner = owner.release;
    const retry = await acquireTurnExecutionWithWait("owned", { timeoutMs: 100 });
    assert.equal(retry.acquired, true);
    retry.release();
  });
  const foreign = acquireTurnExecution("owned");
  assert.equal(foreign.acquired, false);
  releaseOwner?.();
  const next = acquireTurnExecution("owned");
  assert.equal(next.acquired, true);
  next.release();
});

test("independent duplicate waits until the first request releases", async () => {
  const owner = acquireTurnExecution("wait");
  setTimeout(owner.release, 30);
  const next = await acquireTurnExecutionWithWait("wait", { timeoutMs: 500, pollMs: 10 });
  assert.equal(next.acquired, true);
  next.release();
});

test("duplicate times out or stops on an already aborted signal", async () => {
  const owner = acquireTurnExecution("blocked");
  const timeout = await acquireTurnExecutionWithWait("blocked", { timeoutMs: 20, pollMs: 5 });
  assert.equal(timeout.acquired, false);
  const controller = new AbortController();
  controller.abort();
  const aborted = await acquireTurnExecutionWithWait("blocked", { signal: controller.signal });
  assert.equal(aborted.acquired, false);
  owner.release();
});

test("duplicate turn result uses a sanitized 409 body and retry headers", async () => {
  const duplicate = createTurnInProgressResult(3);

  assert.deepEqual(duplicate.body, {
    error: {
      message: "An identical request is already in progress",
      type: "turn_in_progress",
      code: "turn_in_progress",
      reason: undefined,
    },
  });
  assert.equal(duplicate.result.status, 409);
  assert.equal(duplicate.result.errorType, "turn_in_progress");
  assert.equal(duplicate.result.errorCode, "turn_in_progress");
  assert.equal(duplicate.result.response.headers.get("Retry-After"), "1");
  assert.equal(duplicate.result.response.headers.get("X-OmniRoute-Turn-Retry"), "3");
  assert.deepEqual(
    await duplicate.result.response.json(),
    JSON.parse(JSON.stringify(duplicate.body))
  );
});
