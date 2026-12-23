import type { ReleaseItem, SourceRecord } from "./types";

/** The cron runs once a day: anything older than this was already out on the previous run. */
const CRON_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** GitHub sources whose "Incluir prereleases" is not the one the last cron run used (or is unknown). */
export function sourcesWithChangedFilter(
  sources: SourceRecord[],
  lastFilter: Map<string, boolean>
): Set<string> {
  return new Set(
    sources
      .filter((s) => s.kind === "github" && lastFilter.get(s.id) !== (s.includePrereleases ?? false))
      .map((s) => s.id)
  );
}

/**
 * Splits the unseen items into what deserves a push and what must be marked seen in silence:
 * changing the filter uncovers old releases, and those are not news.
 */
export function splitUnseen(
  items: ReleaseItem[],
  seenIds: Set<string>,
  changedFilter: Set<string>,
  now: Date
): { notify: ReleaseItem[]; silent: ReleaseItem[] } {
  const notify: ReleaseItem[] = [];
  const silent: ReleaseItem[] = [];
  for (const it of items) {
    if (seenIds.has(it.id)) continue;
    const old = now.getTime() - new Date(it.publishedAt).getTime() > CRON_INTERVAL_MS;
    (old && changedFilter.has(it.sourceId) ? silent : notify).push(it);
  }
  return { notify, silent };
}
