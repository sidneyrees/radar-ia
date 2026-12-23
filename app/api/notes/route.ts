import { guardApi } from "@/lib/auth/session";
import { fetchOneSource } from "@/lib/fetchChangelog";
import { listSources } from "@/lib/sourcesStore";

/**
 * Full notes of one feed item, as Markdown: ?source=<source id>&item=<item id>. The page only
 * carries excerpts because some notes weigh 100 KB. Reuses the hourly cache of the feed's fetches.
 */
export async function GET(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const item = params.get("item") ?? "";
  const source = (await listSources()).sources.find((s) => s.id === params.get("source"));
  if (!source) return Response.json({ error: "No existe esa fuente." }, { status: 404 });

  try {
    const { notes } = await fetchOneSource(source);
    if (!Object.hasOwn(notes, item)) {
      return Response.json({ error: "Ese lanzamiento ya no está en el feed." }, { status: 404 });
    }
    return Response.json({ notes: notes[item] });
  } catch (err) {
    console.error("GET /api/notes", err);
    return Response.json({ error: "No se pudieron cargar las notas." }, { status: 502 });
  }
}
