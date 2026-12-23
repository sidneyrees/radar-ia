import { fetchOneSource, type SourceFetch } from "./fetchChangelog";
import type { GithubSource, RssSource } from "./types";

/**
 * Turns what the user pasted in "Agregar fuente" into a source config, and proves it works by
 * fetching it once. Throws an Error with a user-facing (Spanish) message when it does not.
 */

export type NewSourceKind = "github" | "rss";
export type ResolvedSource = Omit<GithubSource, "id" | "color"> | Omit<RssSource, "id" | "color">;
export type Resolution = { source: ResolvedSource; fetched: SourceFetch };

const TIMEOUT_MS = 10_000;

export async function resolveSource(
  kind: NewSourceKind,
  rawInput: string,
  includePrereleases = false
): Promise<Resolution> {
  const input = rawInput.trim();
  if (!input) throw new Error("Pegá un repo o una URL.");
  return kind === "github" ? resolveGithub(input, includePrereleases) : resolveRss(input);
}

/** Accepts "owner/repo", "github.com/owner/repo" or any github.com URL inside the repo. */
export function parseGithubInput(input: string): { owner: string; repo: string } | null {
  const cleaned = input
    .replace(/^https?:\/\//i, "")
    .replace(/^(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "");
  const m = cleaned.match(/^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

async function resolveGithub(input: string, includePrereleases: boolean): Promise<Resolution> {
  const parsed = parseGithubInput(input);
  if (!parsed) throw new Error("Usá el formato owner/repo, por ejemplo vercel/next.js.");

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "radar-ia-app",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const res = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) throw new Error(`No encontré el repo ${parsed.owner}/${parsed.repo} en GitHub.`);
  if (res.status === 403 || res.status === 429) {
    throw new Error("GitHub está limitando las consultas (rate limit). Probá de nuevo en un rato.");
  }
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}.`);
  const repo = (await res.json()) as { name: string; owner: { login: string } };

  const source: Omit<GithubSource, "id" | "color"> = {
    kind: "github",
    label: repo.name,
    owner: repo.owner.login,
    repo: repo.name,
    includePrereleases,
  };
  const fetched = await fetchOneSource({ ...source, id: "preview", color: "" });
  if (fetched.items.length === 0 && !fetched.onlyPrereleases) {
    throw new Error(
      `${repo.owner.login}/${repo.name} no publica releases en GitHub, así que no hay nada para seguir.`
    );
  }
  return { source, fetched };
}

/** Blocks obvious internal targets: this endpoint makes the server fetch a user-supplied URL. */
function assertPublicHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error("Esa URL no es válida.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("La URL tiene que ser http o https.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const privateHost =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
    host === "::1" ||
    /^f[cd][0-9a-f]{2}:/.test(host) ||
    /^fe80:/.test(host) ||
    !host.includes(".") && !host.includes(":");
  if (privateHost) throw new Error("Esa URL apunta a una red interna.");
  return url;
}

async function fetchText(url: URL): Promise<{ text: string; finalUrl: string }> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": "radar-ia-app", Accept: "application/rss+xml, application/atom+xml, text/xml, */*" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error("No pude conectarme a esa URL.");
  }
  if (!res.ok) throw new Error(`La URL respondió ${res.status}.`);
  return { text: await res.text(), finalUrl: res.url || url.toString() };
}

function detectFormat(text: string): "rss" | "atom" | null {
  const head = text.slice(0, 2000);
  if (/<feed[\s>]/i.test(head)) return "atom";
  if (/<rss[\s>]/i.test(head) || /<rdf:RDF[\s>]/i.test(head)) return "rss";
  return null;
}

/** On an HTML page, follows <link rel="alternate" type="application/rss+xml|atom+xml" href="..."> */
function discoverFeedLink(html: string, base: string): string | null {
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/rel=["']?alternate/i.test(tag)) continue;
    if (!/type=["']?application\/(rss|atom)\+xml/i.test(tag)) continue;
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    if (href) return new URL(href, base).toString();
  }
  return null;
}

function feedTitle(xml: string): string {
  const m = xml.match(/<title\b[^>]*>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([\s\S]*?))<\/title>/i);
  const title = (m?.[1] ?? m?.[2] ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return title.slice(0, 60);
}

async function resolveRss(input: string): Promise<Resolution> {
  let url = assertPublicHttpUrl(input);
  let { text, finalUrl } = await fetchText(url);
  let format = detectFormat(text);

  if (!format) {
    const discovered = discoverFeedLink(text, finalUrl);
    if (!discovered) {
      throw new Error("Esa URL no es un feed RSS/Atom y la página no enlaza ninguno.");
    }
    url = assertPublicHttpUrl(discovered);
    ({ text, finalUrl } = await fetchText(url));
    format = detectFormat(text);
    if (!format) throw new Error("El feed que enlaza la página no es RSS/Atom válido.");
  }

  const source: Omit<RssSource, "id" | "color"> = {
    kind: "rss",
    label: feedTitle(text) || url.hostname.replace(/^www\./, ""),
    url: url.toString(),
    ...(format === "atom" ? { format: "atom" as const } : {}),
  };
  const fetched = await fetchOneSource({ ...source, id: "preview", color: "" });
  if (fetched.items.length === 0) throw new Error("El feed no tiene entradas que pueda leer.");
  return { source, fetched };
}
