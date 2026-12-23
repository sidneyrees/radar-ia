"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { withoutLegacyPosition } from "@/lib/itemIds";
import { applyPending, takeBatch, withoutSent, type Pending } from "@/lib/readState";

const READ_KEY = "radar-ia:read";
const PENDING_KEY = "radar-ia:read-pending";
/** Set once what this browser had read before syncing existed was queued for upload. */
const MIGRATED_KEY = "radar-ia:read-migrated";
const BATCH = 200;

function load<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage puede fallar (modo privado, cuota llena): no rompe la app.
  }
}

/**
 * Items leídos, compartidos entre dispositivos. localStorage responde al instante y sin conexión;
 * los cambios quedan en una cola que se manda al servidor y se reintenta al volver a la app.
 */
export function useReadState() {
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const ids = useRef<Set<string>>(new Set());
  const pending = useRef<Pending>({});
  const wantPull = useRef(false);
  const running = useRef(false);

  const show = useCallback((next: Set<string>) => {
    ids.current = next;
    setReadIds(next);
    save(READ_KEY, [...next]);
  }, []);

  const sync = useCallback(async () => {
    if (running.current) return; // The loop below picks up whatever was queued meanwhile.
    running.current = true;
    try {
      while (Object.keys(pending.current).length > 0 || wantPull.current) {
        const sent = takeBatch(pending.current, BATCH);
        if (Object.keys(sent).length > 0) {
          const res = await fetch("/api/read", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: sent }),
            keepalive: true,
          });
          if (!res.ok) return;
          pending.current = withoutSent(pending.current, sent);
          save(PENDING_KEY, pending.current);
        } else {
          wantPull.current = false;
          const res = await fetch("/api/read", { credentials: "same-origin" });
          if (!res.ok) return;
          const data = (await res.json()) as { ids: string[] };
          show(applyPending(data.ids, pending.current));
        }
      }
    } catch {
      // Sin conexión: queda en la cola hasta la próxima.
    } finally {
      running.current = false;
    }
  }, [show]);

  useEffect(() => {
    const local = load<string[]>(READ_KEY, []).map(withoutLegacyPosition);
    pending.current = load<Pending>(PENDING_KEY, {});
    if (!load(MIGRATED_KEY, false)) {
      pending.current = { ...Object.fromEntries(local.map((id) => [id, true])), ...pending.current };
      save(PENDING_KEY, pending.current);
      save(MIGRATED_KEY, true);
    }
    show(new Set(local));

    const pull = () => {
      if (document.visibilityState !== "visible") return;
      wantPull.current = true;
      void sync();
    };
    pull();
    document.addEventListener("visibilitychange", pull);
    window.addEventListener("online", pull);
    return () => {
      document.removeEventListener("visibilitychange", pull);
      window.removeEventListener("online", pull);
    };
  }, [show, sync]);

  const mark = useCallback(
    (itemIds: string[], read: boolean) => {
      const changed = itemIds.filter((id) => ids.current.has(id) !== read);
      if (changed.length === 0) return;
      const changes = Object.fromEntries(changed.map((id) => [id, read]));
      pending.current = { ...pending.current, ...changes };
      save(PENDING_KEY, pending.current);
      show(applyPending(ids.current, changes));
      void sync();
    },
    [show, sync]
  );

  return { readIds, mark };
}
