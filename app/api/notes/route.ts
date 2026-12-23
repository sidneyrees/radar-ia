import { guardApi, sessionUser } from "@/lib/auth/session";
import { findNotes } from "@/lib/itemNotes";
import { summariesConfigured } from "@/lib/summarize";
import { getSummary } from "@/lib/summaryStore";

/**
 * Full notes of one item: ?source=<source id>&item=<item id>. The page only carries excerpts because
 * some notes weigh 100 KB. Brings the summary too if it was already generated; never generates one.
 */
export async function GET(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;

  const params = new URL(request.url).searchParams;
  const item = params.get("item") ?? "";
  const [found, summary] = await Promise.all([
    findNotes(user.email, params.get("source") ?? "", item),
    getSummary(item).catch(() => null),
  ]);
  if ("error" in found) return Response.json({ error: found.error }, { status: found.status });
  return Response.json({ notes: found.notes, summary, canSummarize: summariesConfigured() });
}
