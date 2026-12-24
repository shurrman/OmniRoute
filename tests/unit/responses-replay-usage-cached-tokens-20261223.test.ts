import test from "node:test";
import assert from "node:assert/strict";

const { synthesizeResponsesSseFromObject } =
  await import("../../open-sse/handlers/chatCore/responsesObjectToSse.ts");

// wsoft regression (2026-12-23): Codex replayed turns when a forced non-streaming leg (web_search
// fallback) was replayed with cache details but no cached_tokens. Upstream 3.8.56 handles it.
function completedUsage(sse: string): Record<string, unknown> {
  const frame = sse.split("\n\n").find((block) => block.startsWith("event: response.completed"));
  assert.ok(frame, "response.completed replayed");
  const data = JSON.parse(
    frame
      .split("\n")
      .find((line) => line.startsWith("data: "))!
      .slice(6)
  );
  return data.response.usage;
}

test("replayed Responses object (web_search fallback, cold cache) carries cached_tokens: 0", () => {
  // Real OmniRoute shape from 2026-12-23 16:22 MSK: only cache_creation_tokens, no cached_tokens.
  const usage = completedUsage(
    synthesizeResponsesSseFromObject({
      id: "resp_x",
      object: "response",
      status: "completed",
      output: [],
      usage: {
        input_tokens: 3043,
        output_tokens: 4,
        total_tokens: 3047,
        input_tokens_details: { cache_creation_tokens: 33365 },
      },
    })
  ) as { input_tokens_details: Record<string, number> };
  assert.equal(usage.input_tokens_details.cached_tokens, 0);
  assert.equal(usage.input_tokens_details.cache_creation_tokens, 33365);
});
