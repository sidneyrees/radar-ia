/** Feed search: every word must appear, in any order, ignoring case and accents. Pure logic. */

export const MIN_QUERY = 2;
export const MAX_QUERY = 100;

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function searchWords(query: string): string[] {
  return normalize(query.slice(0, MAX_QUERY)).split(/\s+/).filter(Boolean);
}

export function matches(words: string[], ...texts: string[]): boolean {
  const haystack = normalize(texts.join("\n"));
  return words.every((w) => haystack.includes(w));
}
