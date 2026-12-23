import { guardApi, sessionUser } from "@/lib/auth/session";
import { fetchOneSource } from "@/lib/fetchChangelog";
import { getSavedNotes } from "@/lib/savedStore";
import { listSources } from "@/lib/sourcesStore";

/**
 * Full notes of one item, as Markdown: ?source=<source id>&item=<item id>. The page only carries
 * excerpts because some notes weigh 100 KB. Reuses the hourly cache of the feed's fetches; what is
 * no longer in the feed comes from the user's saved copy.
 */
export async function GET(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;

  const params = new URL(request.url).searchParams;
  const item = params.get("item") ?? "";
  const source = (await listSources()).sources.find((s) => s.id === params.get("source"));

  let failed = false;
  if (source) {
    try {
      const { notes } = await fetchOneSource(source);
      if (Object.hasOwn(notes, item)) return Response.json({ notes: notes[item] });
    } catch (err) {
      console.error("GET /api/notes", err);
      failed = true;
    }
  }

  const saved = await getSavedNotes(user.email, item).catch(() => null);
  if (saved !== null) return Response.json({ notes: saved });
  return failed
    ? Response.json({ error: "No se pudieron cargar las notas." }, { status: 502 })
    : Response.json({ error: "Ese lanzamiento ya no está en el feed." }, { status: 404 });
}
