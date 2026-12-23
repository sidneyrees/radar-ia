/**
 * Read/unread changes waiting to reach the server: item id -> read. Pure logic behind
 * `app/use-read-state.ts`.
 */
export type Pending = Record<string, boolean>;

/** What to show: the server's list with the changes it does not know about yet on top. */
export function applyPending(serverIds: Iterable<string>, pending: Pending): Set<string> {
  const ids = new Set(serverIds);
  for (const [id, read] of Object.entries(pending)) {
    if (read) ids.add(id);
    else ids.delete(id);
  }
  return ids;
}

/** Drops what was just sent, except what changed again while the request was on its way. */
export function withoutSent(pending: Pending, sent: Pending): Pending {
  return Object.fromEntries(Object.entries(pending).filter(([id, read]) => sent[id] !== read));
}

export function takeBatch(pending: Pending, size: number): Pending {
  return Object.fromEntries(Object.entries(pending).slice(0, size));
}
