import { guardApi, sessionUser } from "@/lib/auth/session";
import { fetchOneSource } from "@/lib/fetchChangelog";
import { listSaved, removeItem, restoreItem, saveItem } from "@/lib/savedStore";
import { listSources } from "@/lib/sourcesStore";

export const dynamic = "force-dynamic";

const UNAVAILABLE = { error: "No se pudo guardar. Probá de nuevo." };

type Body = { source?: unknown; item?: unknown } | null;

export async function GET(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;
  try {
    return Response.json({ items: await listSaved(user.email) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("GET /api/saved", err);
    return Response.json({ error: "No se pudieron cargar los guardados." }, { status: 503 });
  }
}

/** Body: { source, item } (ids). The copy is taken from the source, not from the browser. */
export async function POST(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;
  const body = (await request.json().catch(() => null)) as Body;
  if (typeof body?.source !== "string" || typeof body.item !== "string") {
    return Response.json({ error: "Datos inválidos." }, { status: 400 });
  }

  try {
    if (await restoreItem(user.email, body.item)) return Response.json({ ok: true });
    const source = (await listSources()).sources.find((s) => s.id === body.source);
    const fetched = source && (await fetchOneSource(source));
    const item = fetched?.items.find((i) => i.id === body.item);
    if (!fetched || !item) {
      return Response.json({ error: "Ese lanzamiento ya no está en el feed. Recargá la página." }, { status: 404 });
    }
    await saveItem(user.email, item, fetched.notes[item.id] ?? "");
    return Response.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error("POST /api/saved", err);
    return Response.json(UNAVAILABLE, { status: 503 });
  }
}

/** Body: { item } (id). */
export async function DELETE(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;
  const body = (await request.json().catch(() => null)) as Body;
  if (typeof body?.item !== "string") return Response.json({ error: "Datos inválidos." }, { status: 400 });
  try {
    await removeItem(user.email, body.item);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/saved", err);
    return Response.json(UNAVAILABLE, { status: 503 });
  }
}
