"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LogOut } from "lucide-react";

export type SessionUser = { email: string; name: string | null; picture: string | null };

function initials(name: string | null, email: string) {
  const source = (name || "").trim() || email;
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function Avatar({ user, size }: { user: SessionUser; size?: "sm" }) {
  return (
    <span className={`avatar${size === "sm" ? " sm" : ""}`}>
      {user.picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.picture} alt="" referrerPolicy="no-referrer" />
      ) : (
        initials(user.name, user.email)
      )}
    </span>
  );
}

async function logout() {
  await fetch("/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
  // Borra el feed cacheado por el service worker para que no quede visible offline.
  if ("caches" in window) {
    await caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => {});
  }
  window.location.replace("/login");
}

/**
 * User menu, as in AtomiCRM / Signal Relay: "full" (sidebar footer: avatar + name + email,
 * opens upward) or "avatar" (top bar on phones, opens downward).
 */
export default function UserMenu({ user, variant }: { user: SessionUser; variant: "full" | "avatar" }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !anchor.current || !menu.current) return;
    const r = anchor.current.getBoundingClientRect();
    const m = menu.current.getBoundingClientRect();
    const top = variant === "full" ? r.top - m.height - 4 : r.bottom + 4;
    const left = variant === "full" ? r.left : r.right - m.width;
    setPos({
      top: Math.max(4, top),
      left: Math.max(4, Math.min(left, window.innerWidth - m.width - 4)),
    });
    menu.current.querySelector<HTMLButtonElement>(".menu-item")?.focus();
  }, [open, variant]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !anchor.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const label = user.name || user.email;

  return (
    <>
      {variant === "full" ? (
        <button
          ref={anchor}
          className="user-trigger"
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          title={user.email}
          onClick={() => setOpen((v) => !v)}
        >
          <Avatar user={user} />
          <span className="user-meta">
            <span className="name truncate">{label}</span>
            <span className="email truncate">{user.email}</span>
          </span>
        </button>
      ) : (
        <button
          ref={anchor}
          className="user-trigger-avatar"
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Cuenta"
          onClick={() => setOpen((v) => !v)}
        >
          <Avatar user={user} size="sm" />
        </button>
      )}
      {open && (
        <div
          ref={menu}
          className="menu"
          role="menu"
          style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden", top: 0, left: 0 }}
        >
          <div className="menu-label truncate">{label}</div>
          <div className="menu-separator" role="separator" />
          <button className="menu-item destructive" role="menuitem" type="button" onClick={logout}>
            <LogOut className="icon" />
            Cerrar sesión
          </button>
        </div>
      )}
    </>
  );
}
