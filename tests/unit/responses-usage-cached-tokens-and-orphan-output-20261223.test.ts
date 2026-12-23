import test from "node:test";
import assert from "node:assert/strict";

const { ensureResponsesUsageDetails } =
  await import("../../open-sse/utils/ensureResponsesUsageDetails.ts");
const { openaiToOpenAIResponsesResponse } =
  await import("../../open-sse/translator/response/openai-responses.ts");
const { openaiResponsesToOpenAIRequest } =
  await import("../../open-sse/translator/request/openai-responses.ts");
const { openaiToClaudeRequest } =
  await import("../../open-sse/translator/request/openai-to-claude.ts");
const { synthesizeResponsesSseFromObject } =
  await import("../../open-sse/handlers/chatCore/responsesObjectToSse.ts");
const { initState } = await import("../../open-sse/translator/index.ts");
const { FORMATS } = await import("../../open-sse/translator/formats.ts");

function responsesCompleted(chunks: unknown[]) {
  const state = initState(FORMATS.OPENAI_RESPONSES);
  const events: Array<{ event: string; data: Record<string, unknown> }> = [];
  for (const chunk of [...chunks, null]) {
    const out = openaiToOpenAIResponsesResponse(chunk, state) as typeof events | null;
    if (out) events.push(...out);
  }
  return events.find(
    (e) => e.event === "response.completed" || e.data?.type === "response.completed"
  );
}

test("ensureResponsesUsageDetails: missing usage becomes zero numbers", () => {
  const usage = ensureResponsesUsageDetails(undefined) as Record<string, Record<string, number>>;
  assert.equal(usage.input_tokens_details.cached_tokens, 0);
  assert.equal(usage.input_tokens, 0);
  assert.equal(usage.total_tokens, 0);
});

test("ensureResponsesUsageDetails: keeps real cached tokens and cache creation", () => {
  const usage = ensureResponsesUsageDetails({
    input_tokens: 10,
    output_tokens: 2,
    input_tokens_details: { cache_creation_tokens: 500 },
    prompt_tokens_details: { cached_tokens: 7 },
  }) as Record<string, Record<string, number>>;
  assert.equal(usage.input_tokens_details.cached_tokens, 7);
  assert.equal(usage.input_tokens_details.cache_creation_tokens, 500);
  assert.equal(usage.total_tokens, 12);
});

test("response.completed without any upstream usage carries cached_tokens: 0", () => {
  const completed = responsesCompleted([
    {
      id: "c1",
      object: "chat.completion.chunk",
      model: "m",
      choices: [{ index: 0, delta: { content: "OK" }, finish_reason: null }],
    },
    {
      id: "c1",
      object: "chat.completion.chunk",
      model: "m",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    },
  ]);
  assert.ok(completed, "response.completed emitted");
  const response = ((completed!.data as Record<string, unknown>).response ?? completed!.data) as {
    usage: { input_tokens_details: Record<string, number> };
  };
  assert.equal(response.usage.input_tokens_details.cached_tokens, 0);
});

test("response.completed keeps cache_creation_tokens from usage that has no cached_tokens", () => {
  const completed = responsesCompleted([
    {
      id: "c2",
      object: "chat.completion.chunk",
      model: "m",
      choices: [{ index: 0, delta: { content: "OK" }, finish_reason: "stop" }],
      usage: {
        prompt_tokens: 16,
        completion_tokens: 4,
        total_tokens: 20,
        prompt_tokens_details: { cache_creation_tokens: 4000 },
      },
    },
  ]);
  const response = ((completed!.data as Record<string, unknown>).response ?? completed!.data) as {
    usage: { input_tokens_details: Record<string, number> };
  };
  assert.equal(response.usage.input_tokens_details.cached_tokens, 0);
  assert.equal(response.usage.input_tokens_details.cache_creation_tokens, 4000);
});

test("function_call_output without call_id becomes a user message in Responses -> Chat", () => {
  const result = openaiResponsesToOpenAIRequest(
    "claude-opus-5-6",
    {
      model: "claude-opus-5-6",
      input: [
        { type: "message", role: "user", content: [{ type: "input_text", text: "Say hi." }] },
        { type: "message", role: "assistant", content: [{ type: "output_text", text: "Hi!" }] },
        { type: "function_call_output", output: "SECRET-TASK: reply with PINEAPPLE" },
      ],
    },
    true,
    { provider: "claude" }
  ) as { messages: Array<Record<string, Record<string, number>>> };
  const last = result.messages[result.messages.length - 1];
  assert.equal(last.role, "user");
  assert.match(String(last.content), /SECRET-TASK: reply with PINEAPPLE/);
});

test("function_call_output with a call_id is still a tool message", () => {
  const result = openaiResponsesToOpenAIRequest(
    "claude-opus-5-6",
    {
      model: "claude-opus-5-6",
      input: [
        { type: "message", role: "user", content: [{ type: "input_text", text: "pwd" }] },
        { type: "function_call", call_id: "call_1", name: "shell", arguments: "{}" },
        { type: "function_call_output", call_id: "call_1", output: "/tmp" },
      ],
    },
    true,
    { provider: "claude" }
  ) as { messages: Array<Record<string, Record<string, number>>> };
  assert.equal(result.messages[result.messages.length - 1].role, "tool");
});

test("Chat -> Claude keeps an id-less tool message as user text, request ends with user", () => {
  const result = openaiToClaudeRequest(
    "claude-opus-5-6",
    {
      messages: [
        { role: "user", content: "Say hi." },
        { role: "assistant", content: "Hi!" },
        { role: "tool", content: "SECRET-TASK: reply with PINEAPPLE" },
      ],
    },
    true
  ) as { messages: Array<Record<string, Record<string, number>>> };
  const last = result.messages[result.messages.length - 1];
  assert.equal(last.role, "user");
  assert.match(JSON.stringify(last.content), /SECRET-TASK: reply with PINEAPPLE/);
});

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

test("replayed Responses object without usage still gets numeric usage", () => {
  const usage = completedUsage(
    synthesizeResponsesSseFromObject({
      id: "resp_y",
      object: "response",
      status: "completed",
      output: [],
    })
  ) as { input_tokens_details: Record<string, number> };
  assert.equal(usage.input_tokens_details.cached_tokens, 0);
});
