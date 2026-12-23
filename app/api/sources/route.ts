import { guardApi } from "@/lib/auth/session";
import { fetchOneSource } from "@/lib/fetchChangelog";
import { addSeenIds } from "@/lib/push";
import { resolveSource, type NewSourceKind } from "@/lib/resolveSource";
import { revalidateFeed } from "@/lib/revalidateFeed";
import { createSource, listSources, nextColor } from "@/lib/sourcesStore";
import type { Source } from "@/lib/types";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-f]{6}$/i;

export async function GET(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  return Response.json(await listSources());
}

/** Body: { kind: "github" | "rss", input: string, label?: string, color?: string, includePrereleases?: boolean } */
export async function POST(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as {
    kind?: string;
    input?: string;
    label?: string;
    color?: string;
    includePrereleases?: unknown;
  } | null;
  if (!body || (body.kind !== "github" && body.kind !== "rss") || typeof body.input !== "string") {
    return Response.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const { sources, editable } = await listSources();
  if (!editable) return Response.json({ error: "La base de datos no está disponible." }, { status: 503 });

  let resolved;
  try {
    resolved = await resolveSource(body.kind as NewSourceKind, body.input, body.includePrereleases === true);
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 422 });
  }

  const duplicate = sources.find((s) =>
    resolved.source.kind === "github"
      ? s.kind === "github" &&
        s.owner.toLowerCase() === resolved.source.owner.toLowerCase() &&
        s.repo.toLowerCase() === resolved.source.repo.toLowerCase()
      : s.kind === "rss" && s.url === resolved.source.url
  );
  if (duplicate) {
    return Response.json({ error: `Ya está en la lista como "${duplicate.label}".` }, { status: 409 });
  }

  const label = body.label?.trim().slice(0, 60) || resolved.source.label;
  const color = body.color && HEX.test(body.color) ? body.color : nextColor(sources.map((s) => s.color));
  let created;
  try {
    created = await createSource({ ...resolved.source, label, color } as Omit<Source, "id">);
  } catch (err) {
    console.error("POST /api/sources", err);
    return Response.json({ error: "No se pudo guardar." }, { status: 500 });
  }

  // What the source already published is history, not news: mark it seen so the daily push
  // does not announce five "new" releases the day after adding it.
  await fetchOneSource(created)
    .then(({ items }) => addSeenIds(items.map((i) => i.id)))
    .catch(() => {});

  revalidateFeed();
  return Response.json({ source: created }, { status: 201 });
}
