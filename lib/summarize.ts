import Anthropic from "@anthropic-ai/sdk";
import { SUMMARY_PROMPT, SUMMARY_SCHEMA, parseSummary, type ReleaseSummary } from "./summary";

/** Fixed on purpose: larger models cost about 40 times more per summary. */
export const SUMMARY_MODEL = "claude-haiku-5-5";

export function summariesConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Calls the API (paid). Throws if there is no usable summary. */
export async function summarize(notes: string): Promise<ReleaseSummary> {
  const client = new Anthropic();
  const response = await client.messages.create(
    {
      model: SUMMARY_MODEL,
      max_tokens: 8000,
      system: SUMMARY_PROMPT,
      messages: [{ role: "user", content: notes }],
      output_config: { effort: "low", format: { type: "json_schema", schema: SUMMARY_SCHEMA } },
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
