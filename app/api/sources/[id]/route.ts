import { guardApi } from "@/lib/auth/session";
import { revalidateFeed } from "@/lib/revalidateFeed";
import { deleteSource, updateSource } from "@/lib/sourcesStore";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-f]{6}$/i;

type Ctx = { params: Promise<{ id: string }> };

/** Body: any of { paused: boolean, label: string, color: "#rrggbb", notify: boolean, includePrereleases: boolean (GitHub only) } */
export async function PATCH(request: Request, { params }: Ctx) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const { id } = await params;

  const body = (await request.json().catch(() => null)) as {
    paused?: unknown;
    label?: unknown;
    color?: unknown;
    includePrereleases?: unknown;
    notify?: unknown;
  } | null;
  if (!body) return Response.json({ error: "Datos inválidos." }, { status: 400 });

  const patch: { paused?: boolean; label?: string; color?: string; includePrereleases?: boolean; notify?: boolean } = {};
  if (typeof body.paused === "boolean") patch.paused = body.paused;
  if (typeof body.notify === "boolean") patch.notify = body.notify;
  if (typeof body.includePrereleases === "boolean") patch.includePrereleases = body.includePrereleases;
  if (typeof body.label === "string") {
    const label = body.label.trim().slice(0, 60);
    if (!label) return Response.json({ error: "El nombre no puede quedar vacío." }, { status: 400 });
    patch.label = label;
  }
  if (typeof body.color === "string") {
    if (!HEX.test(body.color)) return Response.json({ error: "Color inválido." }, { status: 400 });
    patch.color = body.color;
  }
  if (Object.keys(patch).length === 0) return Response.json({ error: "Nada para cambiar." }, { status: 400 });

  try {
    const source = await updateSource(id, patch);
    if (!source) return Response.json({ error: "No existe esa fuente." }, { status: 404 });
    revalidateFeed();
    return Response.json({ source });
  } catch (err) {
    console.error("PATCH /api/sources", err);
    return Response.json({ error: "No se pudo guardar." }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const { id } = await params;
  try {
    if (!(await deleteSource(id))) return Response.json({ error: "No existe esa fuente." }, { status: 404 });
    revalidateFeed();
    return Response.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/sources", err);
    return Response.json({ error: "No se pudo quitar." }, { status: 500 });
  }
}
