export type GithubSource = {
  kind: "github";
  id: string;
  label: string;
  owner: string;
  repo: string;
  color: string;
  /** Missing means false: sources saved before this option existed hide prereleases too. */
  includePrereleases?: boolean;
};

export type RssSource = {
  kind: "rss";
  id: string;
  label: string;
  url: string;
  color: string;
  format?: "rss" | "atom";
  categoryFilter?: string[];
};

export type MarkdownSource = {
  kind: "markdown";
  id: string;
  label: string;
  url: string;
  color: string;
  pageUrl: string;
  format: "dated-bullets";
};

export type Source = GithubSource | RssSource | MarkdownSource;

export type SourceKind = Source["kind"];

/** A source as stored: the fetch config plus how the app treats it. */
export type SourceRecord = Source & {
  paused: boolean;
  /** Push alerts. Missing means true: sources saved before this option existed keep alerting. */
  notify?: boolean;
};

export type ReleaseItem = {
  id: string;
  sourceId: string;
  sourceLabel: string;
  sourceColor: string;
  version: string;
  title: string;
  url: string;
  publishedAt: string;
  excerpt: string;
};

/** Why a GitHub source has nothing in the feed although it did publish: all of it is hidden. */
export type OnlyPrereleases = {
  /** Prereleases hidden within the feed window. */
  hidden: number;
  /** True when it only got through the latest releases, not the whole window. */
  truncated: boolean;
};

export type ChangelogResult = {
  items: ReleaseItem[];
  failedSources: string[];
  failedSourceIds: string[];
  /** By source id. */
  onlyPrereleases: Record<string, OnlyPrereleases>;
  fetchedAt: string;
};
