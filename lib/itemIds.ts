/**
 * Ids of the items of a dated Markdown page, newest first. They depend on the heading and not on
 * the position, so a new entry on top does not turn the others into "new" ones. Should a heading
 * repeat, the older entry keeps the plain id and the newer ones get a suffix.
 */
export function datedItemIds(sourceId: string, keys: string[]): string[] {
  const ids: string[] = [];
  const count = new Map<string, number>();
  for (const key of [...keys].reverse()) {
    const n = (count.get(key) ?? 0) + 1;
    count.set(key, n);
    ids.unshift(`${sourceId}-${key}${n > 1 ? `~${n}` : ""}`);
  }
  return ids;
}

/**
 * Ids used to end in the position ("claude-platform-2026-12-22T00:00:00.000Z-0"). Read and
 * already-notified lists still hold those, so they go through here when loaded.
 */
export function withoutLegacyPosition(id: string): string {
  return id.replace(/(-\d{4}-\d{2}-\d{2}T[\d:.]+Z)-\d+$/, "$1");
}
