import {
  ReleaseItem,
  ChangelogResult,
  Source,
  GithubSource,
  RssSource,
  MarkdownSource,
  OnlyPrereleases,
} from "./types";
import {
  PAGE_SIZE,
  RELEASES_PER_SOURCE,
  collectReleases,
  publishedAt,
  type GithubRelease,
} from "./githubReleases";
import { decodeEntities, feedHtmlToMarkdown } from "./feedHtml";
import { datedItemIds } from "./itemIds";

const GITHUB_API = "https://api.github.com";
export const MAX_AGE_MONTHS = 3;

/** Oldest date that still gets into the feed. */
export function feedCutoff(): Date {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - MAX_AGE_MONTHS);
  return cutoff;
}

function stripMarkdown(md: string, maxLen = 220): string {
  const text = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>#-]/g, " ")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > maxLen ? text.slice(0, maxLen).trim() + "…" : text;
}

function stripHtml(text: string, maxLen = 220): string {
  const clean = decodeEntities(text)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > maxLen ? clean.slice(0, maxLen).trim() + "…" : clean;
}

function extractVersion(title: string): string | null {
  const m = title.match(/v?\d+\.\d+(\.\d+)?/i);
  return m ? m[0] : null;
}

export type SourceFetch = {
  items: ReleaseItem[];
  /** Full notes by item id, as Markdown. Kept out of the items: the page only needs excerpts. */
  notes: Record<string, string>;
  /** Prereleases left out by the source's filter, within the feed window. Always 0 for non-GitHub. */
  hiddenPrereleases: number;
  /** The repo has releases, but the filter left none. */
  onlyPrereleases: boolean;
  /** Stopped at the page cap before covering the window. */
  truncated: boolean;
};

/** The feed reads through an hourly cache; the cron needs what is out right now. */
export type FetchOptions = { fresh?: boolean };

function cachePolicy({ fresh }: FetchOptions): RequestInit {
  return fresh ? { cache: "no-store" } : { next: { revalidate: 3600 } };
}

async function fetchGithubSource(source: GithubSource, options: FetchOptions): Promise<SourceFetch> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "radar-ia-app",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  // The URL does not depend on the filter, so switching the option reuses the cached pages.
  const fetchPage = async (page: number): Promise<GithubRelease[]> => {
    const res = await fetch(
      `${GITHUB_API}/repos/${source.owner}/${source.repo}/releases?per_page=${PAGE_SIZE}&page=${page}`,
      { headers, ...cachePolicy(options) }
    );
    if (!res.ok) throw new Error(`${source.id}: GitHub respondió ${res.status}`);
    return res.json();
  };

  const cutoff = feedCutoff();
  const { releases, hidden, truncated } = await collectReleases(fetchPage, {
    includePrereleases: source.includePrereleases ?? false,
    cutoff,
  });

  return {
    items: releases.map((r) => ({
      id: `${source.id}-${r.id}`,
      sourceId: source.id,
      sourceLabel: source.label,
      sourceColor: source.color,
      version: r.tag_name,
      title: r.name?.trim() || r.tag_name,
      url: r.html_url,
      publishedAt: publishedAt(r),
      excerpt: r.body ? stripMarkdown(r.body) : "Sin descripción publicada.",
    })),
    hiddenPrereleases: hidden.filter((r) => new Date(publishedAt(r)) >= cutoff).length,
    onlyPrereleases: releases.length === 0 && hidden.length > 0,
    notes: Object.fromEntries(releases.map((r) => [`${source.id}-${r.id}`, r.body ?? ""])),
    truncated,
  };
}

type RawItem = {
  title: string;
  link: string;
  pubDate: string;
  description: string;
  categories: string[];
  /** Full text as Markdown. */
  notes: string;
};

type ItemsAndNotes = Pick<SourceFetch, "items" | "notes">;

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}\\b[^>]*>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))<\\/${tag}>`);
  const match = block.match(re);
  if (!match) return "";
  return (match[1] ?? match[2] ?? "").trim();
}

function extractAllTags(block: string, tag: string): string[] {
  const re = new RegExp(`<${tag}\\b[^>]*>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))<\\/${tag}>`, "g");
  return [...block.matchAll(re)].map((m) => (m[1] ?? m[2] ?? "").trim());
}

function parseRssItems(xml: string): RawItem[] {
  const blocks = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/g) || [];
  return blocks.map((block) => ({
    title: extractTag(block, "title"),
    link: extractTag(block, "link"),
    pubDate: extractTag(block, "pubDate"),
    description: extractTag(block, "description"),
    categories: extractAllTags(block, "category"),
    notes: feedHtmlToMarkdown(extractTag(block, "description")),
  }));
}

function parseAtomItems(xml: string): RawItem[] {
  const blocks = xml.match(/<entry\b[^>]*>[\s\S]*?<\/entry>/g) || [];
  return blocks.map((block) => {
    const linkMatch =
      block.match(/<link\b[^>]*\brel="alternate"[^>]*\bhref="([^"]*)"/) ||
      block.match(/<link\b[^>]*\bhref="([^"]*)"/);
    return {
      title: extractTag(block, "title"),
      link: linkMatch ? linkMatch[1] : "",
      pubDate: extractTag(block, "updated"),
      description: extractTag(block, "content"),
      categories: [],
      notes: feedHtmlToMarkdown(extractTag(block, "content")),
    };
  });
}

async function fetchRssSource(source: RssSource, options: FetchOptions): Promise<ItemsAndNotes> {
  const res = await fetch(source.url, {
    headers: { "User-Agent": "radar-ia-app" },
    next: { revalidate: 3600 },
  });

  if (!res.ok) {
    throw new Error(`${source.id}: feed respondió ${res.status}`);
  }

  const xml = await res.text();
  const rawItems = source.format === "atom" ? parseAtomItems(xml) : parseRssItems(xml);

  const filter = source.categoryFilter?.map((c) => c.toLowerCase());
  const filtered = filter
    ? rawItems.filter((it) => it.categories.some((c) => filter.includes(c.toLowerCase())))
    : rawItems;

  const notes: Record<string, string> = {};
  const items = filtered.slice(0, RELEASES_PER_SOURCE).map((it) => {
    const published = it.pubDate ? new Date(it.pubDate) : new Date();
    const id = `${source.id}-${it.link || it.title}`;
    notes[id] = it.notes;
    return {
      id,
      sourceId: source.id,
      sourceLabel: source.label,
      sourceColor: source.color,
      version: extractVersion(it.title) ?? published.toISOString().slice(0, 10),
      title: it.title || "(sin título)",
      url: it.link,
      publishedAt: published.toISOString(),
      excerpt: it.description ? stripHtml(it.description) : "Sin descripción publicada.",
    };
  });
  return { items, notes };
}

function slugifyDateHeading(dateLine: string): string {
  return dateLine
    .toLowerCase()
    .replace(/,/g, "")
    .replace(/\s+/g, "-");
}

function stripOrdinalSuffix(dateLine: string): string {
  return dateLine.replace(/(\d+)(st|nd|rd|th)\b/, "$1");
}

function parseDatedBulletsMarkdown(md: string): RawItem[] {
  const sections = md.split(/\n### /).slice(1);
  return sections.map((section) => {
    const newlineIdx = section.indexOf("\n");
    const dateLine = (newlineIdx === -1 ? section : section.slice(0, newlineIdx)).trim();
    const body = newlineIdx === -1 ? "" : section.slice(newlineIdx + 1);

    const bullets = body
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("* ") || l.startsWith("- "));

    const date = new Date(stripOrdinalSuffix(dateLine));

    return {
      title: bullets[0] ? stripMarkdown(bullets[0]) : dateLine,
      link: "",
      pubDate: isNaN(date.getTime()) ? "" : date.toISOString(),
      description: stripMarkdown(bullets.join(" ")),
      categories: [],
      notes: body.trim(),
    };
  });
}

async function fetchMarkdownSource(source: MarkdownSource, options: FetchOptions): Promise<ItemsAndNotes> {
  const res = await fetch(source.url, {
    headers: { "User-Agent": "radar-ia-app" },
    next: { revalidate: 3600 },
  });

  if (!res.ok) {
    throw new Error(`${source.id}: doc respondió ${res.status}`);
  }

  const md = await res.text();
  const rawItems =
    source.format === "dated-bullets" ? parseDatedBulletsMarkdown(md) : [];
  const ids = datedItemIds(source.id, rawItems.map((it) => it.pubDate || it.title));

  const notes: Record<string, string> = {};
  const items = rawItems.slice(0, RELEASES_PER_SOURCE).map((it, idx) => {
    const published = it.pubDate ? new Date(it.pubDate) : new Date();
    const anchorSource = rawItems[idx].pubDate ? published.toDateString() : "";
    const id = ids[idx];
    notes[id] = it.notes;
    return {
      id,
      sourceId: source.id,
      sourceLabel: source.label,
      sourceColor: source.color,
      version: published.toISOString().slice(0, 10),
      title: it.title,
      url: anchorSource ? `${source.pageUrl}#${slugifyDateHeading(anchorSource)}` : source.pageUrl,
      publishedAt: published.toISOString(),
      excerpt: it.description || "Sin descripción publicada.",
    };
  });
  return { items, notes };
}

export async function fetchOneSource(source: Source, options: FetchOptions = {}): Promise<SourceFetch> {
  if (source.kind === "github") return fetchGithubSource(source, options);
  const fetched = await (source.kind === "rss" ? fetchRssSource(source, options) : fetchMarkdownSource(source, options));
  return { ...fetched, hiddenPrereleases: 0, onlyPrereleases: false, truncated: false };
}

/** Fetches the given sources (pass only the active ones) and merges them into one feed. */
export async function getChangelog(sources: Source[], options: FetchOptions = {}): Promise<ChangelogResult> {
  const settled = await Promise.allSettled(sources.map((s) => fetchOneSource(s, options)));

  const items: ReleaseItem[] = [];
  const failedSources: string[] = [];
  const failedSourceIds: string[] = [];
  const onlyPrereleases: Record<string, OnlyPrereleases> = {};
  const cutoff = feedCutoff();

  settled.forEach((result, i) => {
    if (result.status === "fulfilled") {
      const recent = result.value.items.filter((it) => new Date(it.publishedAt) >= cutoff);
      items.push(...recent);
      if (recent.length === 0 && result.value.hiddenPrereleases > 0) {
        onlyPrereleases[sources[i].id] = {
          hidden: result.value.hiddenPrereleases,
          truncated: result.value.truncated,
        };
      }
    } else {
      failedSources.push(sources[i].label);
      failedSourceIds.push(sources[i].id);
    }
  });

  items.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

  return { items, failedSources, failedSourceIds, onlyPrereleases, fetchedAt: new Date().toISOString() };
}
