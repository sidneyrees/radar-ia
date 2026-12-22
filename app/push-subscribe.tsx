"use client";

import { useCallback, useEffect, useState } from "react";

export type PushStatus = "unsupported" | "checking" | "off" | "on" | "denied" | "busy";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const base64Safe = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64Safe);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Estado y acciones de las notificaciones push (Web Push + VAPID). */
export function usePush() {
  const [status, setStatus] = useState<PushStatus>("checking");

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    ) {
      setStatus("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setStatus("denied");
      return;
    }
    navigator.serviceWorker.ready.then(async (reg) => {
      const sub = await reg.pushManager.getSubscription();
      setStatus(sub ? "on" : "off");
    });
  }, []);

  const subscribe = useCallback(async () => {
    setStatus("busy");
    try {
      const reg = await navigator.serviceWorker.ready;
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!
        ) as BufferSource,
      });
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      setStatus("on");
    } catch {
      setStatus("off");
    }
  }, []);

  const unsubscribe = useCallback(async () => {
    setStatus("busy");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setStatus("off");
    } catch {
      setStatus("on");
    }
  }, []);

  const toggle = useCallback(() => {
    if (status === "on") unsubscribe();
    else if (status === "off") subscribe();
  }, [status, subscribe, unsubscribe]);

  return { status, toggle };
}

export function pushLabel(status: PushStatus): string {
  switch (status) {
    case "on":
      return "Avisos activos";
    case "denied":
      return "Avisos bloqueados";
    case "busy":
      return "Actualizando…";
    default:
      return "Activar avisos";
  }
}

export function pushTitle(status: PushStatus): string {
  switch (status) {
    case "on":
      return "Notificaciones activas — clic para desactivar";
    case "denied":
      return "Notificaciones bloqueadas en el navegador: activalas desde la configuración del sitio";
    default:
      return "Activar notificaciones de nuevos lanzamientos";
  }
}
