import { guardApi } from "@/lib/auth/session";
import { feedCutoff } from "@/lib/fetchChangelog";
import { resolveSource, type NewSourceKind } from "@/lib/resolveSource";

export const dynamic = "force-dynamic";

/** Body: { kind, input, includePrereleases? }. Validates without saving; returns the resolved source and 3 sample items. */
export async function POST(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as {
    kind?: string;
    input?: string;
    includePrereleases?: unknown;
  } | null;
  if (!body || (body.kind !== "github" && body.kind !== "rss") || typeof body.input !== "string") {
    return Response.json({ error: "Datos inválidos." }, { status: 400 });
  }
  try {
    const { source, fetched } = await resolveSource(
      body.kind as NewSourceKind,
      body.input,
      body.includePrereleases === true
    );
    const sample = fetched.items;
    const newest = sample.reduce((max, i) => Math.max(max, new Date(i.publishedAt).getTime()), 0);
    return Response.json({
      source,
      sample: sample.slice(0, 3).map((i) => ({ title: i.title, version: i.version, publishedAt: i.publishedAt })),
      stale: newest < feedCutoff().getTime(),
      onlyPrereleases: fetched.onlyPrereleases || (newest < feedCutoff().getTime() && fetched.hiddenPrereleases > 0),
    });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 422 });
  }
}
