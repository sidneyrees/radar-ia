import { guardApi, sessionUser } from "@/lib/auth/session";
import { fetchOneSource } from "@/lib/fetchChangelog";
import { listSavedNotes } from "@/lib/savedStore";
import { MIN_QUERY, matches, searchWords } from "@/lib/search";
import { activeSources } from "@/lib/sourcesStore";

/**
 * Ids of the feed and saved items that match ?q= counting their full notes, which the page does
 * not have. Reuses the hourly cache of the feed's fetches.
 */
export async function GET(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;

  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (query.length < MIN_QUERY) return Response.json({ ids: [] });
  const words = searchWords(query);

  // One source (or the database) failing only leaves its own items out.
  const [saved, ...sources] = await Promise.allSettled([
    listSavedNotes(user.email),
    ...(await activeSources()).map((s) => fetchOneSource(s)),
  ]);
  const ids = new Set<string>();
  if (saved.status === "fulfilled") {
    for (const s of saved.value as Awaited<ReturnType<typeof listSavedNotes>>) {
      if (matches(words, s.id, s.notes)) ids.add(s.id);
    }
  }
  for (const result of sources) {
    if (result.status !== "fulfilled") continue;
    const { items, notes } = result.value as Awaited<ReturnType<typeof fetchOneSource>>;
    for (const it of items) {
      if (matches(words, it.sourceLabel, it.title, it.version, notes[it.id] ?? "")) ids.add(it.id);
    }
  }
  return Response.json({ ids: [...ids] });
}
