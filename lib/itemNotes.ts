import { fetchOneSource } from "./fetchChangelog";
import { getSavedNotes } from "./savedStore";
import { listSources } from "./sourcesStore";

export type NotesResult = { notes: string } | { error: string; status: number };

/**
 * Full notes of one item, as Markdown. Reuses the hourly cache of the feed's fetches; what is no
 * longer in the feed comes from the user's saved copy.
 */
export async function findNotes(email: string, sourceId: string, itemId: string): Promise<NotesResult> {
  const source = (await listSources()).sources.find((s) => s.id === sourceId);

  let failed = false;
  if (source) {
    try {
      const { notes } = await fetchOneSource(source);
      if (Object.hasOwn(notes, itemId)) return { notes: notes[itemId] };
    } catch (err) {
      console.error("findNotes", err);
      failed = true;
    }
  }

  const saved = await getSavedNotes(email, itemId).catch(() => null);
  if (saved !== null) return { notes: saved };
  return failed
    ? { error: "No se pudieron cargar las notas.", status: 502 }
    : { error: "Ese lanzamiento ya no está en el feed.", status: 404 };
}
