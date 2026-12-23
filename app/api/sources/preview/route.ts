import { guardApi } from "@/lib/auth/session";
import { MAX_AGE_MONTHS } from "@/lib/fetchChangelog";
import { resolveSource, type NewSourceKind } from "@/lib/resolveSource";

export const dynamic = "force-dynamic";

/** Body: { kind, input }. Validates without saving; returns the resolved source and 3 sample items. */
export async function POST(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as { kind?: string; input?: string } | null;
  if (!body || (body.kind !== "github" && body.kind !== "rss") || typeof body.input !== "string") {
    return Response.json({ error: "Datos inválidos." }, { status: 400 });
  }
  try {
    const { source, sample } = await resolveSource(body.kind as NewSourceKind, body.input);
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - MAX_AGE_MONTHS);
    const newest = sample.reduce((max, i) => Math.max(max, new Date(i.publishedAt).getTime()), 0);
    return Response.json({
      source,
      sample: sample.slice(0, 3).map((i) => ({ title: i.title, version: i.version, publishedAt: i.publishedAt })),
      stale: newest < cutoff.getTime(),
    });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 422 });
  }
}
