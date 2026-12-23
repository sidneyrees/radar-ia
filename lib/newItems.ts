import type { ReleaseItem, SourceRecord } from "./types";

/** Used when a source has no recorded check yet: anything older was out long before this run. */
const DEFAULT_LOOKBACK_MS = 24 * 60 * 60 * 1000;

/** How the previous cron run left a GitHub source. */
export type FilterState = { includePrereleases: boolean; checkedAt: Date | null };

/**
 * GitHub sources whose "Incluir prereleases" is not the one the last run used (or is unknown),
 * with the time of that run: what was published before it is not news.
 */
export function sourcesWithChangedFilter(
  sources: SourceRecord[],
  last: Map<string, FilterState>,
  now: Date
): Map<string, Date> {
  const changed = new Map<string, Date>();
  for (const s of sources) {
    if (s.kind !== "github") continue;
    const state = last.get(s.id);
    if (state?.includePrereleases === (s.includePrereleases ?? false)) continue;
    changed.set(s.id, state?.checkedAt ?? new Date(now.getTime() - DEFAULT_LOOKBACK_MS));
  }
  return changed;
}

/**
 * Splits the unseen items into what deserves a push and what must be marked seen in silence:
 * everything from a muted source (so turning its alerts back on does not announce the backlog)
 * and the old releases that changing the filter uncovers.
 */
export function splitUnseen(
  items: ReleaseItem[],
  seenIds: Set<string>,
  { muted, changedFilter }: { muted: Set<string>; changedFilter: Map<string, Date> }
): { notify: ReleaseItem[]; silent: ReleaseItem[] } {
  const notify: ReleaseItem[] = [];
  const silent: ReleaseItem[] = [];
  for (const it of items) {
    if (seenIds.has(it.id)) continue;
    const lastCheck = changedFilter.get(it.sourceId);
    const old = lastCheck !== undefined && new Date(it.publishedAt) <= lastCheck;
    (old || muted.has(it.sourceId) ? silent : notify).push(it);
  }
  return { notify, silent };
}
