"use client";

import { useEffect, useMemo, useState } from "react";
import { MIN_QUERY, matches, searchWords } from "@/lib/search";
import type { ReleaseItem } from "@/lib/types";

const DEBOUNCE_MS = 300;
const NO_IDS: ReadonlySet<string> = new Set();

/**
 * Búsqueda en dos tiempos: lo que está en pantalla responde al instante y el servidor suma los
 * que coinciden por sus notas completas.
 */
export function useSearch(query: string) {
  const q = query.trim();
  const active = q.length >= MIN_QUERY;
  const [inNotes, setInNotes] = useState<{ q: string; ids: ReadonlySet<string> } | null>(null);

  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/search?${new URLSearchParams({ q })}`, { credentials: "same-origin", signal: abort.signal })
        .then((res) => (res.ok ? res.json() : { ids: [] }))
        .then((data: { ids: string[] }) => setInNotes({ q, ids: new Set(data.ids) }))
        .catch(() => {
          if (!abort.signal.aborted) setInNotes({ q, ids: NO_IDS });
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [q, active]);

  const words = useMemo(() => searchWords(q), [q]);
  const ids = inNotes?.q === q ? inNotes.ids : NO_IDS;
  return {
    active,
    searching: active && inNotes?.q !== q,
    match: (item: ReleaseItem) =>
      !active || ids.has(item.id) || matches(words, item.sourceLabel, item.title, item.version, item.excerpt),
  };
}
