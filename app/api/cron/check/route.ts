import { NextRequest, NextResponse } from "next/server";
import webpush from "web-push";
import { getChangelog } from "@/lib/fetchChangelog";
import { sourcesWithChangedFilter, splitUnseen } from "@/lib/newItems";
import { revalidateFeed } from "@/lib/revalidateFeed";
import { listSources } from "@/lib/sourcesStore";
import { isOurWorkflow } from "@/lib/auth/githubOidc";
import {
  pushStorageConfigured,
  getSeenIds,
  addSeenIds,
  getFilterStates,
  saveFilterStates,
  getAllSubscriptions,
  removeSubscription,
} from "@/lib/push";

export const dynamic = "force-dynamic";

/** Vercel's cron sends CRON_SECRET; the hourly workflow sends a token signed by GitHub. */
async function isAuthorized(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET;
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (secret && (token === secret || new URL(req.url).searchParams.get("secret") === secret)) return true;
  return token !== undefined && (await isOurWorkflow(token));
}

export async function GET(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  }
  if (!pushStorageConfigured()) {
    return NextResponse.json({ error: "Neon no configurado" }, { status: 500 });
  }

  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  if (!vapidPublic || !vapidPrivate) {
    return NextResponse.json({ error: "VAPID no configurado" }, { status: 500 });
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:hola@example.com",
    vapidPublic,
    vapidPrivate
  );

  const { sources: all, editable } = await listSources();
  if (!editable) {
    // Those are the built-in defaults, without the user's muted and paused sources.
    return NextResponse.json({ error: "la base de datos no responde" }, { status: 503 });
  }
  const sources = all.filter((s) => !s.paused);
  const startedAt = new Date();
  const { items, failedSourceIds } = await getChangelog(sources, { fresh: true });
  const seenIds = await getSeenIds();
  // A source that failed keeps its old state, so the change is handled on the next good run.
  const readable = sources.filter((s) => !failedSourceIds.includes(s.id));
  const { notify, silent } = splitUnseen(items, seenIds, {
    muted: new Set(sources.filter((s) => s.notify === false).map((s) => s.id)),
    changedFilter: sourcesWithChangedFilter(readable, await getFilterStates(), startedAt),
  });

  // Seen first, state after: if this stops halfway, the next run silences them again.
  await addSeenIds(silent.map((i) => i.id));
  // Claimed before sending: if two runs overlap, each release is announced by only one.
  const claimed = await addSeenIds(notify.map((i) => i.id));
  const newItems = notify.filter((i) => claimed.has(i.id));
  await saveFilterStates(
    readable.flatMap((s) =>
      s.kind === "github" ? [{ sourceId: s.id, includePrereleases: s.includePrereleases ?? false }] : []
    ),
    startedAt
  );

  // The page has its own hourly cache: refresh it so what gets announced is already there.
  if (newItems.length + silent.length > 0) revalidateFeed();

  if (newItems.length === 0) {
    return NextResponse.json({ sent: false, newItems: 0, failedSources: failedSourceIds.length });
  }

  const bySource = new Map<string, number>();
  for (const it of newItems) bySource.set(it.sourceLabel, (bySource.get(it.sourceLabel) || 0) + 1);
  const sourceNames = [...bySource.keys()];

  const title =
    newItems.length === 1
      ? `${newItems[0].sourceLabel}: ${newItems[0].title}`
      : `${newItems.length} lanzamientos nuevos`;
  const body =
    newItems.length === 1
      ? newItems[0].excerpt.slice(0, 120)
      : sourceNames.slice(0, 4).join(", ") + (sourceNames.length > 4 ? "…" : "");

  const payload = JSON.stringify({
    title,
    body,
    url: newItems.length === 1 ? newItems[0].url : "/",
  });

  const subs = await getAllSubscriptions();
  let delivered = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(sub, payload);
        delivered++;
      } catch (err) {
        const status = (err as { statusCode?: number } | null)?.statusCode;
        if (status === 404 || status === 410) {
          await removeSubscription(sub.endpoint);
        }
      }
    })
  );

  return NextResponse.json({ sent: delivered > 0, newItems: newItems.length, delivered, failedSources: failedSourceIds.length });
}
