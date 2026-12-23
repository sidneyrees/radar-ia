import Anthropic from "@anthropic-ai/sdk";
import { SUMMARY_PROMPT, SUMMARY_SCHEMA, parseSummary, supportsFallbacks, type ReleaseSummary } from "./summary";

export const SUMMARY_MODEL = process.env.SUMMARY_MODEL || "claude-opus-5-6";

export function summariesConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Calls the API (paid). Throws if there is no usable summary. */
export async function summarize(notes: string): Promise<ReleaseSummary> {
  const client = new Anthropic();
  const response = await client.beta.messages.create(
    {
      model: SUMMARY_MODEL,
      max_tokens: 8000,
      system: SUMMARY_PROMPT,
      messages: [{ role: "user", content: notes }],
      output_config: { effort: "low", format: { type: "json_schema", schema: SUMMARY_SCHEMA } },
      // If a safety filter declines the notes, another model answers within the same call.
      ...(supportsFallbacks(SUMMARY_MODEL) && {
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default" as const,
      }),
    },
    // Covers the retries too: it has to end before the route's maxDuration.
    { signal: AbortSignal.timeout(55_000) },
  );

  const { input_tokens, output_tokens } = response.usage;
  console.log(`summary: ${response.model}, ${input_tokens} in, ${output_tokens} out, ${response.stop_reason}`);

  if (response.stop_reason !== "end_turn") throw new Error(`summary stopped: ${response.stop_reason}`);
  const text = response.content.findLast((block) => block.type === "text")?.text ?? "";
  const summary = parseSummary(text);
  if (!summary) throw new Error("summary does not match the schema");
  return summary;
}
