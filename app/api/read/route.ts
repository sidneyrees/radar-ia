import { guardApi, sessionUser } from "@/lib/auth/session";
import { getReadIds, saveRead } from "@/lib/readStore";

export const dynamic = "force-dynamic";

const MAX_IDS = 500;
const MAX_ID_LENGTH = 2000;

export async function GET(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;
  try {
    return Response.json({ ids: await getReadIds(user.email) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("GET /api/read", err);
    return Response.json({ error: "No se pudo leer." }, { status: 503 });
  }
}

/** Body: { items: { [itemId]: boolean } } -- true marks it read, false unread. */
export async function POST(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;

  const body = (await request.json().catch(() => null)) as { items?: unknown } | null;
  const entries =
    body?.items && typeof body.items === "object" && !Array.isArray(body.items) ? Object.entries(body.items) : null;
  if (
    !entries ||
    entries.length > MAX_IDS ||
    entries.some(([id, read]) => typeof read !== "boolean" || !id || id.length > MAX_ID_LENGTH)
  ) {
    return Response.json({ error: "Datos inválidos." }, { status: 400 });
  }

  try {
    await saveRead(
      user.email,
      entries.filter(([, read]) => read).map(([id]) => id),
      entries.filter(([, read]) => !read).map(([id]) => id)
    );
    return Response.json({ ok: true });
  } catch (err) {
    console.error("POST /api/read", err);
    return Response.json({ error: "No se pudo guardar." }, { status: 503 });
  }
}
