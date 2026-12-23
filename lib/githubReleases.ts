/**
 * Which GitHub releases of a repo make it into the feed. Pure logic (no fetch, no env), so
 * `npm test` can load it directly. The order matters: filter prereleases, then drop duplicate
 * tags, and only then cut to RELEASES_PER_SOURCE.
 */

export type GithubRelease = {
  id: number;
  tag_name: string;
  name: string | null;
  html_url: string;
  published_at: string | null;
  created_at: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
};

export const RELEASES_PER_SOURCE = 5;
/** 20 per page keeps repos with very long notes under Next's 2 MB limit per cached fetch. */
export const PAGE_SIZE = 20;
export const MAX_PAGES = 5;

/** The marker must be its own segment ("-rc1", "beta.0"), never part of a word ("device"). */
const PRERELEASE_MARKER = /(?:^|[^a-z0-9])(?:canary|nightly|preview|alpha|beta|rc|dev)\d*(?![a-z0-9])/i;

export function isPrerelease(r: Pick<GithubRelease, "prerelease" | "tag_name" | "name">): boolean {
  return r.prerelease || PRERELEASE_MARKER.test(r.tag_name) || PRERELEASE_MARKER.test(r.name ?? "");
}

function hasFullVersion(tag: string): boolean {
  return /\d+\.\d+\.\d+/.test(tag);
}

function normalizeNotes(body: string | null): string {
  return (body ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Drops moving tags ("stable", "v2") that repeat a versioned release ("n8n@3.7.5") of the same
 * repo. Two full versions with identical notes are different releases and both stay. Empty notes
 * prove nothing, so they never count as a match.
 */
export function dropAliasTags(releases: GithubRelease[]): GithubRelease[] {
  const versionedNotes = new Set(
    releases.filter((r) => hasFullVersion(r.tag_name)).map((r) => normalizeNotes(r.body))
  );
  versionedNotes.delete("");
  return releases.filter((r) => hasFullVersion(r.tag_name) || !versionedNotes.has(normalizeNotes(r.body)));
}

export function publishedAt(r: GithubRelease): string {
  return r.published_at || r.created_at;
}

export type Selection = {
  releases: GithubRelease[];
  /** Everything the prerelease filter left out, whatever its age. */
  hidden: GithubRelease[];
};

export function selectReleases(all: GithubRelease[], includePrereleases: boolean): Selection {
  const published = all.filter((r) => !r.draft);
  const kept = includePrereleases ? published : published.filter((r) => !isPrerelease(r));
  return {
    releases: dropAliasTags(kept).slice(0, RELEASES_PER_SOURCE),
    hidden: includePrereleases ? [] : published.filter(isPrerelease),
  };
}

/** A moving tag at the very end of a page may have its versioned twin on the next one. */
function mayHaveTwinOnNextPage(selected: GithubRelease[], page: GithubRelease[]): boolean {
  const tail = new Set(page.slice(-RELEASES_PER_SOURCE).map((r) => r.id));
  return selected.some((r) => tail.has(r.id) && !hasFullVersion(r.tag_name) && normalizeNotes(r.body) !== "");
}

/**
 * Reads pages until there are enough releases, the window is over, or MAX_PAGES is reached.
 * `truncated` means it stopped at MAX_PAGES with older releases still inside the window.
 */
export async function collectReleases(
  fetchPage: (page: number) => Promise<GithubRelease[]>,
  { includePrereleases, cutoff }: { includePrereleases: boolean; cutoff: Date }
): Promise<Selection & { truncated: boolean }> {
  const byId = new Map<number, GithubRelease>();
  let selection: Selection = { releases: [], hidden: [] };

  for (let page = 1; page <= MAX_PAGES; page++) {
    let batch: GithubRelease[];
    try {
      batch = await fetchPage(page);
    } catch (err) {
      // A later page failing should not throw away what the earlier ones already gave.
      if (selection.releases.length > 0) return { ...selection, truncated: false };
      throw err;
    }
    // Pages are cached separately, so a release can show up in two of them.
    for (const r of batch) if (!byId.has(r.id)) byId.set(r.id, r);
    selection = selectReleases([...byId.values()], includePrereleases);

    const enough =
      selection.releases.length >= RELEASES_PER_SOURCE && !mayHaveTwinOnNextPage(selection.releases, batch);
    const windowOver = batch.every((r) => new Date(publishedAt(r)) < cutoff);
    if (enough || windowOver || batch.length < PAGE_SIZE) return { ...selection, truncated: false };
  }
  return { ...selection, truncated: true };
}
