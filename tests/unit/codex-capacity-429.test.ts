import test from "node:test";
import assert from "node:assert/strict";
import { isTransientCodexCapacity429 } from "../../open-sse/services/codexAccount/capacity429.ts";

test("capacity is distinct from quota exhaustion", () => {
  const message = "Codex is at capacity, please try again later";
  assert.equal(isTransientCodexCapacity429(429, message), true);
  assert.equal(isTransientCodexCapacity429(503, message), false);
  assert.equal(isTransientCodexCapacity429(429, `${message}; quota exhausted`), false);
  assert.equal(isTransientCodexCapacity429(429, message, { "x-codex-primary-used-percent": "100" }), false);
  assert.equal(isTransientCodexCapacity429(429, message, { "x-ratelimit-remaining": "0" }), false);
});
