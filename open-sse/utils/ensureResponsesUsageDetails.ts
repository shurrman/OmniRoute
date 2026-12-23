type UsageLike = Record<string, unknown>;

/**
 * Codex treats a Responses stream whose `response.completed` lacks
 * `usage.input_tokens_details.cached_tokens` as truncated and replays the turn, which
 * Claude then rejects (assistant-prefill 400). Always return a usage object that carries
 * a numeric `cached_tokens` (0 when the upstream reported nothing).
 */
export function ensureResponsesUsageDetails(usage: unknown): UsageLike {
  const base: UsageLike =
    usage && typeof usage === "object" && !Array.isArray(usage) ? { ...(usage as UsageLike) } : {};
  const num = (value: unknown, fallback = 0) =>
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  const input = num(base.input_tokens, num(base.prompt_tokens));
  const output = num(base.output_tokens, num(base.completion_tokens));
  const details =
    base.input_tokens_details && typeof base.input_tokens_details === "object"
      ? { ...(base.input_tokens_details as UsageLike) }
      : {};
  const promptDetails =
    base.prompt_tokens_details && typeof base.prompt_tokens_details === "object"
      ? (base.prompt_tokens_details as UsageLike)
      : {};
  details.cached_tokens = num(details.cached_tokens, num(promptDetails.cached_tokens));
  return {
    ...base,
    input_tokens: input,
    output_tokens: output,
    total_tokens: num(base.total_tokens, input + output),
    input_tokens_details: details,
  };
}
