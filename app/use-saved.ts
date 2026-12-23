"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReleaseItem } from "@/lib/types";

const SAVED_KEY = "radar-ia:saved";

/** Releases guardados. La copia en localStorage es solo para mostrar algo antes de que responda el servidor. */
export function useSaved(onError: (message: string) => void) {
  const [saved, setSaved] = useState<ReleaseItem[]>([]);
  const current = useRef<ReleaseItem[]>([]);
  /** Cambia con cada clic: una lista pedida antes del clic ya no sirve. */
  const version = useRef(0);
  /** Los cambios van de a uno, para que guardar y quitar rápido termine en lo último que se tocó. */
  const queue = useRef<Promise<void>>(Promise.resolve());

  const show = useCallback((items: ReleaseItem[]) => {
    current.current = items;
    setSaved(items);
    try {
      window.localStorage.setItem(SAVED_KEY, JSON.stringify(items));
    } catch {
      // Sin copia local: se vuelve a pedir en la próxima visita.
    }
  }, []);

  const pull = useCallback(async () => {
    const startedAt = version.current;
    try {
      const res = await fetch("/api/saved", { credentials: "same-origin" });
      if (!res.ok) return;
      const { items } = (await res.json()) as { items: ReleaseItem[] };
      if (version.current === startedAt) show(items);
    } catch {
      // Sin conexión: queda la copia local.
    }
  }, [show]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SAVED_KEY);
      if (raw) show(JSON.parse(raw));
    } catch {
      // ignore
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void queue.current.then(pull);
    };
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [show, pull]);

  const setItemSaved = useCallback(
    (item: ReleaseItem, save: boolean) => {
      version.current++;
      const rest = current.current.filter((i) => i.id !== item.id);
      show(save ? [item, ...rest] : rest);

      queue.current = queue.current.then(async () => {
        let error = "No se pudo guardar. Revisá la conexión.";
        try {
          const res = await fetch("/api/saved", {
            method: save ? "POST" : "DELETE",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ source: item.sourceId, item: item.id }),
          });
          if (res.ok) return;
          error = (await res.json().catch(() => ({}))).error || error;
        } catch {
          // Cae al aviso de abajo.
        }
        version.current++;
        const others = current.current.filter((i) => i.id !== item.id);
        show(save ? others : [item, ...others]);
        onError(error);
      });
    },
    [show, onError]
  );

  const savedIds = useMemo(() => new Set(saved.map((i) => i.id)), [saved]);
  return { saved, savedIds, setItemSaved };
}
