"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellOff,
  Bookmark,
  Check,
  CheckCheck,
  ChevronDown,
  Filter,
  Inbox,
  Layers,
  Loader2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Search,
  SlidersHorizontal,
  Sun,
  Undo2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { OnlyPrereleases, ReleaseItem, SourceRecord } from "@/lib/types";
import { relativeDate } from "@/lib/formatDate";
import { MAX_QUERY } from "@/lib/search";
import { pushLabel, pushTitle, usePush, type PushStatus } from "./push-subscribe";
import UserMenu, { type SessionUser } from "./user-menu";
import SourcesManager from "./sources-manager";
import ReleasePanel from "./release-panel";
import { useReadState } from "./use-read-state";
import { useSaved } from "./use-saved";
import { useSearch } from "./use-search";

const THEME_KEY = "radar_theme";
const SIDEBAR_KEY = "radar_sidebar";
const TICKER_KEY = "radar_ticker";
const DAY = 24 * 60 * 60 * 1000;
const TOAST_MS = 8000;

type View = "all" | "unread" | "saved" | "sources";

type Toast = { text: string; undo?: () => void };

function store(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Sin persistencia: el cambio vale para esta visita.
  }
}

function capped(n: number) {
  return n > 99 ? "99+" : String(n);
}

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <Radar strokeWidth={2} />
    </span>
  );
}

function NavBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return <span className={`nav-badge${className ? ` ${className}` : ""}`}>{capped(count)}</span>;
}

export default function RadarApp({
  items,
  sources: allSources,
  sourcesEditable,
  failedSources,
  onlyPrereleases,
  fetchedAt,
}: {
  items: ReleaseItem[];
  sources: SourceRecord[];
  sourcesEditable: boolean;
  failedSources: string[];
  onlyPrereleases: Record<string, OnlyPrereleases>;
  fetchedAt: string;
}) {
  const [view, setView] = useState<View>("all");
  const [source, setSource] = useState<string>("all");
  const { readIds, mark } = useReadState();
  const [openItem, setOpenItem] = useState<ReleaseItem | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const showError = useCallback((text: string) => setToast({ text }), []);
  const { saved, savedIds, setItemSaved } = useSaved(showError);
  const [query, setQuery] = useState("");
  const search = useSearch(query);
  const searchInput = useRef<HTMLInputElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [dark, setDark] = useState(false);
  const [tickerOn, setTickerOn] = useState(true);
  const [tickerPaused, setTickerPaused] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const push = usePush();
  const router = useRouter();
  // Paused sources only show up in the manager; feed, sidebar and filters use the active ones.
  const sources = useMemo(() => allSources.filter((s) => !s.paused), [allSources]);

  // La página es ISR y el proxy ya exige sesión; esto trae el usuario para el menú y,
  // si la sesión venció mientras la app estaba abierta (o servida desde el SW), vuelve al login.
  useEffect(() => {
    fetch("/auth/me", { credentials: "same-origin" })
      .then(async (res) => {
        if (res.status === 401) {
          window.location.replace("/login");
          return;
        }
        if (res.ok) setUser((await res.json()).user);
      })
      .catch(() => {
        // Offline: se queda con lo que hay en pantalla.
      });
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    setDark(html.classList.contains("dark"));
    setCollapsed(html.getAttribute("data-sidebar") === "collapsed");
    try {
      setTickerOn(window.localStorage.getItem(TICKER_KEY) !== "off");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // "/" lleva al buscador, salvo que ya se esté escribiendo en algún campo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, dialog");
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || typing || !searchInput.current) return;
      e.preventDefault();
      searchInput.current.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // El panel ocupa una entrada del historial: en el celular, "atrás" lo cierra en vez de salir.
  useEffect(() => {
    const onPop = () => setOpenItem(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const closePanel = useCallback(() => {
    if (window.history.state?.radarPanel) window.history.back();
    else setOpenItem(null);
  }, []);

  /** Clic normal abre el panel; Ctrl/Cmd/Shift + clic sigue abriendo el original. */
  function openRelease(e: React.MouseEvent, item: ReleaseItem) {
    mark([item.id], true);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.history.pushState({ ...window.history.state, radarPanel: true }, "");
    setOpenItem(item);
  }

  function markAllRead(ids: string[]) {
    mark(ids, true);
    const s = ids.length === 1 ? "" : "s";
    setToast({ text: `${ids.length} marcado${s} como leído${s}`, undo: () => mark(ids, false) });
  }

  function toggleSaved(item: ReleaseItem) {
    const save = !savedIds.has(item.id);
    setItemSaved(item, save);
    // Guardar se ve en el botón; quitar puede ser un toque sin querer.
    setToast(save ? null : { text: "Quitado de Guardados", undo: () => setItemSaved(item, true) });
  }

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    store(THEME_KEY, next ? "dark" : "light");
  }

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.setAttribute("data-sidebar", "collapsed");
    else document.documentElement.removeAttribute("data-sidebar");
    store(SIDEBAR_KEY, next ? "collapsed" : "open");
  }

  function closeTicker() {
    setTickerOn(false);
    store(TICKER_KEY, "off");
  }

  function go(nextView: View, nextSource: string = "all") {
    setView(nextView);
    setSource(nextSource);
    window.scrollTo({ top: 0 });
  }

  const stats = useMemo(() => {
    const total = new Map<string, number>();
    const unread = new Map<string, number>();
    let unreadAll = 0;
    for (const item of items) {
      total.set(item.sourceId, (total.get(item.sourceId) || 0) + 1);
      if (!readIds.has(item.id)) {
        unread.set(item.sourceId, (unread.get(item.sourceId) || 0) + 1);
        unreadAll++;
      }
    }
    return { total, unread, unreadAll };
  }, [items, readIds]);

  const last30d = useMemo(
    () => items.filter((i) => Date.now() - new Date(i.publishedAt).getTime() < 30 * DAY).length,
    [items]
  );

  // Los guardados pueden no estar ya en el feed: esa vista tiene su propia lista y no usa leído/no leído.
  const inSaved = view === "saved";
  const inView = inSaved ? saved : items;
  const filtered = inView.filter(
    (i) =>
      (source === "all" || i.sourceId === source) &&
      (view !== "unread" || !readIds.has(i.id)) &&
      search.match(i)
  );
  const unreadInView = inSaved ? [] : filtered.filter((i) => !readIds.has(i.id));
  const countIn = (id: string) => (inSaved ? saved.filter((i) => i.sourceId === id).length : stats.total.get(id) || 0);
  const activeSource = sources.find((s) => s.id === source);
  const sourceColor = (id: string) => sources.find((s) => s.id === id)?.color;
  const title = { all: "Feed", unread: "Sin leer", saved: "Guardados", sources: "Fuentes" }[view];
  const feedView: View = view === "unread" ? "unread" : "all";

  // Ticker: lo de los últimos 14 días; si no hay nada, los 8 más recientes.
  const tickerItems = useMemo(() => {
    const recent = items.filter((i) => Date.now() - new Date(i.publishedAt).getTime() < 14 * DAY);
    return (recent.length > 0 ? recent : items).slice(0, 12);
  }, [items]);
  const tickerDuration = Math.max(20, tickerItems.length * 4) * 1.25;

  return (
    <div className="shell">
      {/* Sidebar desktop: 240px, colapsa a rail de 56px */}
      <aside className="sidebar" aria-label="Navegación principal">
        <button className="brand" onClick={() => go("all")} title="Radar IA">
          <BrandMark />
          <span className="brand-name">Radar IA</span>
        </button>

        <div className="sidebar-scroll">
          <nav>
            <div className="nav-group">
              <div className="nav-group-items">
                <button
                  className={`nav-item${view === "all" && source === "all" ? " active" : ""}`}
                  onClick={() => go("all")}
                  title="Todo"
                >
                  <span className="nav-icon-wrap">
                    <Layers className="icon" />
                  </span>
                  <span className="label">Todo</span>
                  <span className="count readout">{items.length}</span>
                </button>
                <button
                  className={`nav-item${view === "unread" && source === "all" ? " active" : ""}`}
                  onClick={() => go("unread")}
                  title="Sin leer"
                >
                  <span className="nav-icon-wrap">
                    <Inbox className="icon" />
                    <NavBadge count={stats.unreadAll} />
                  </span>
                  <span className="label">Sin leer</span>
                  <NavBadge count={stats.unreadAll} />
                </button>
                <button
                  className={`nav-item${inSaved ? " active" : ""}`}
                  onClick={() => go("saved")}
                  title="Guardados"
                >
                  <span className="nav-icon-wrap">
                    <Bookmark className="icon" />
                  </span>
                  <span className="label">Guardados</span>
                  <span className="count readout">{saved.length}</span>
                </button>
              </div>
            </div>

            <div className={`nav-group${sourcesOpen ? "" : " closed"}`}>
              <button
                className="nav-group-header eyebrow"
                onClick={() => setSourcesOpen((v) => !v)}
                aria-expanded={sourcesOpen}
              >
                Fuentes
                <ChevronDown className="icon-3-5" />
              </button>
              <div className="nav-group-items">
                {sources.map((s) => {
                  const unread = stats.unread.get(s.id) || 0;
                  return (
                    <button
                      key={s.id}
                      className={`nav-item${source === s.id && !inSaved ? " active" : ""}`}
                      onClick={() => go(feedView, s.id)}
                      title={s.label}
                    >
                      <span className="nav-icon-wrap">
                        <span className="dot" style={{ background: s.color }} aria-hidden="true" />
                        <NavBadge count={unread} />
                      </span>
                      <span className="label">{s.label}</span>
                      {unread > 0 ? (
                        <NavBadge count={unread} />
                      ) : (
                        <span className="count readout">{stats.total.get(s.id) || 0}</span>
                      )}
                    </button>
                  );
                })}
                <button
                  className={`nav-item${view === "sources" ? " active" : ""}`}
                  onClick={() => go("sources")}
                  title="Gestionar fuentes"
                >
                  <span className="nav-icon-wrap">
                    <SlidersHorizontal className="icon" />
                  </span>
                  <span className="label">Gestionar fuentes</span>
                </button>
              </div>
            </div>
          </nav>
        </div>

        <div className="sidebar-footer">
          <PushRow status={push.status} onToggle={push.toggle} />
          {user && <UserMenu user={user} variant="full" />}
        </div>
      </aside>

      <div className="content">
        <header className="topbar">
          <div className="topbar-left">
            <button className="brand mobile-only" onClick={() => go("all")}>
              <BrandMark />
              <span className="brand-name">Radar IA</span>
            </button>
            <div className="desktop-only" style={{ alignItems: "center", gap: 8, minWidth: 0 }}>
              <button
                className="icon-btn"
                onClick={toggleSidebar}
                title={collapsed ? "Expandir barra lateral" : "Colapsar barra lateral"}
                aria-label={collapsed ? "Expandir barra lateral" : "Colapsar barra lateral"}
              >
                {collapsed ? <PanelLeftOpen className="icon" /> : <PanelLeftClose className="icon" />}
              </button>
              <nav className="breadcrumbs" aria-label="Breadcrumb">
                <button onClick={() => go("all")}>Inicio</button>
                <span aria-hidden="true">/</span>
                {activeSource ? (
                  <>
                    <button onClick={() => go(view)}>{title}</button>
                    <span aria-hidden="true">/</span>
                    <span className="current">{activeSource.label}</span>
                  </>
                ) : (
                  <span className="current">{title}</span>
                )}
              </nav>
            </div>
          </div>
          <div className="topbar-right">
            <PushIconButton status={push.status} onToggle={push.toggle} />
            <button
              className="icon-btn"
              onClick={toggleTheme}
              title={dark ? "Modo claro" : "Modo oscuro"}
              aria-label={dark ? "Modo claro" : "Modo oscuro"}
            >
              {dark ? <Sun className="icon" /> : <Moon className="icon" />}
            </button>
            {user && (
              <span className="mobile-only" style={{ marginLeft: 4 }}>
                <UserMenu user={user} variant="avatar" />
              </span>
            )}
          </div>
        </header>

        <main className="main">
          {view === "sources" ? (
            <SourcesManager
              sources={allSources}
              editable={sourcesEditable}
              items={items}
              onlyPrereleases={onlyPrereleases}
              onChanged={() => router.refresh()}
            />
          ) : (
          <div className="page">
            <div className="page-header">
              <div className="page-header-row">
                <div className="page-title-wrap">
                  <h1 className="page-title">{activeSource ? activeSource.label : title}</h1>
                  <button
                    className={`icon-btn${filtersOpen || activeSource ? " on" : ""}`}
                    onClick={() => setFiltersOpen((v) => !v)}
                    title="Filtrar por fuente"
                    aria-label="Filtrar por fuente"
                    aria-expanded={filtersOpen}
                  >
                    <Filter className="icon" />
                    {activeSource && <span className="filter-count">1</span>}
                  </button>
                </div>
                {!inSaved && <div className="page-actions">
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => markAllRead(unreadInView.map((i) => i.id))}
                    disabled={unreadInView.length === 0}
                  >
                    <CheckCheck className="icon" />
                    Marcar todo como leído
                  </button>
                </div>}
              </div>
              <p className="page-sub">
                {inSaved
                  ? "Lo que apartaste para después. Queda acá aunque salga del feed."
                  : "Lanzamientos de tu stack de IA en un solo feed — sin ir herramienta por herramienta."}
              </p>

              <div className="search" role="search">
                {search.searching ? <Loader2 className="icon spin" /> : <Search className="icon" />}
                <input
                  ref={searchInput}
                  className="input"
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  value={query}
                  maxLength={MAX_QUERY}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setQuery("");
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  placeholder="Buscar por texto o versión"
                  aria-label="Buscar lanzamientos"
                  autoComplete="off"
                  spellCheck={false}
                />
                {query && (
                  <button
                    className="icon-btn"
                    onClick={() => {
                      setQuery("");
                      searchInput.current?.focus();
                    }}
                    title="Borrar búsqueda"
                    aria-label="Borrar búsqueda"
                  >
                    <X className="icon-3-5" />
                  </button>
                )}
              </div>

              {filtersOpen && (
                <div className="filter-row" role="tablist" aria-label="Filtrar por herramienta">
                  <button
                    className={`chip${source === "all" ? " on" : ""}`}
                    onClick={() => setSource("all")}
                    role="tab"
                    aria-selected={source === "all"}
                  >
                    Todas <span className="readout">{inView.length}</span>
                  </button>
                  {sources.map((s) => (
                    <button
                      key={s.id}
                      className={`chip${source === s.id ? " on" : ""}`}
                      onClick={() => setSource(s.id)}
                      role="tab"
                      aria-selected={source === s.id}
                    >
                      <span className="dot" style={{ background: s.color }} aria-hidden="true" />
                      {s.label} <span className="readout">{countIn(s.id)}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="filter-row">
                <span className="count">
                  <span className="readout">{filtered.length}</span> lanzamiento
                  {filtered.length === 1 ? "" : "s"}
                  {unreadInView.length > 0 && (
                    <>
                      {" · "}
                      <span style={{ color: "var(--blue-text)" }}>
                        {unreadInView.length} sin leer
                      </span>
                    </>
                  )}
                </span>
              </div>
            </div>

            {failedSources.length > 0 && (
              <div className="notice" role="status">
                <AlertTriangle className="icon-3-5" />
                <span>
                  No se pudo cargar: {failedSources.join(", ")}. Puede ser rate limit de GitHub — se
                  reintenta solo en la próxima actualización.
                </span>
              </div>
            )}

            {filtered.length === 0 ? (
              search.active ? (
                <div className="empty">
                  <p className="t">{search.searching ? "Buscando en las notas…" : "Sin resultados"}</p>
                  {!search.searching && (
                    <>
                      <p className="d">
                        Nada coincide con “{query.trim()}”{view !== "all" || source !== "all" ? " en esta vista" : ""}.
                      </p>
                      {(view !== "all" || source !== "all") && (
                        <button className="btn btn-outline btn-sm" onClick={() => go("all")}>
                          Buscar en todo el feed
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : inSaved ? (
                <div className="empty">
                  <span className="ic">
                    <Bookmark className="icon-5" />
                  </span>
                  <p className="t">{activeSource ? `Nada guardado de ${activeSource.label}` : "Todavía no guardaste nada"}</p>
                  <p className="d">Tocá el marcador de un lanzamiento para leerlo después.</p>
                </div>
              ) : view === "unread" && items.length > 0 ? (
                <div className="empty">
                  <span className="ic">
                    <CheckCheck className="icon-5" />
                  </span>
                  <p className="t">Todo al día</p>
                  <p className="d">No hay lanzamientos sin leer{activeSource ? ` de ${activeSource.label}` : ""}.</p>
                  <button className="btn btn-outline btn-sm" onClick={() => go("all", source)}>
                    Ver todo
                  </button>
                </div>
              ) : (
                <div className="empty">
                  <p className="t">Nada por acá todavía</p>
                  <p className="d">Sin lanzamientos en los últimos 3 meses.</p>
                </div>
              )
            ) : (
              <div className="feed">
                {filtered.map((item) => {
                  const isRead = !inSaved && readIds.has(item.id);
                  const isSaved = savedIds.has(item.id);
                  return (
                    <div key={item.id} className="release-wrap">
                    <a
                      className={`release${isRead ? " is-read" : ""}`}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => openRelease(e, item)}
                    >
                      <div className="release-meta">
                        <span className="source">
                          <span
                            className="dot"
                            style={{ background: sourceColor(item.sourceId) ?? item.sourceColor }}
                            aria-hidden="true"
                          />
                          {item.sourceLabel}
                        </span>
                        {item.version && (
                          <span className="badge badge-sm badge-outline badge-mono">{item.version}</span>
                        )}
                        <span className="when readout" suppressHydrationWarning>
                          {relativeDate(item.publishedAt)}
                        </span>
                      </div>
                      <h2 className="release-title">
                        {!isRead && !inSaved && <span className="unread" title="Sin leer" />}
                        {item.title}
                      </h2>
                      {item.excerpt && <p className="release-excerpt">{item.excerpt}</p>}
                    </a>
                    <div className="release-actions">
                    <button
                      className={`icon-btn${isSaved ? " is-saved" : ""}`}
                      onClick={() => toggleSaved(item)}
                      aria-pressed={isSaved}
                      title={isSaved ? "Quitar de Guardados" : "Guardar para después"}
                      aria-label={`Guardar: ${item.sourceLabel} ${item.title}`}
                    >
                      <Bookmark className="icon-3-5" />
                    </button>
                    {!inSaved && <button
                      className="icon-btn"
                      onClick={() => mark([item.id], !isRead)}
                      title={isRead ? "Marcar como no leído" : "Marcar como leído"}
                      aria-label={`Marcar como ${isRead ? "no leído" : "leído"}: ${item.sourceLabel} ${item.title}`}
                    >
                      {isRead ? <Undo2 className="icon-3-5" /> : <Check className="icon-3-5" />}
                    </button>}
                    </div>
                    </div>
                  );
                })}
              </div>
            )}

            <p className="page-foot">
              Fuentes rastreadas: {sources.map((s) => s.label).join(" · ")}. Se actualiza cada hora;
              lo de más de 3 meses se descarta. Para sumar, pausar o quitar fuentes, andá a{" "}
              <button className="link" onClick={() => go("sources")}>Gestionar fuentes</button>.
            </p>
          </div>
          )}
        </main>

        {tickerOn && tickerItems.length > 0 && (
          <div className="statusbar-wrap">
            <div className="statusbar">
              <span className="summary">
                <span className={`dot${failedSources.length > 0 ? " warn" : ""}`} aria-hidden="true" />
                <span suppressHydrationWarning>
                  {stats.unreadAll} sin leer · {last30d} en 30 días · {sources.length} fuentes · act.{" "}
                  {relativeDate(fetchedAt)}
                </span>
              </span>
              <span className="vsep" aria-hidden="true" />
              <div
                className="ticker"
                role="marquee"
                onMouseEnter={() => setTickerPaused(true)}
                onMouseLeave={() => setTickerPaused(false)}
                onTouchStart={() => setTickerPaused((v) => !v)}
              >
                <div
                  className={`ticker-track${tickerPaused ? " paused" : ""}`}
                  style={{ ["--ticker-duration" as string]: `${tickerDuration}s` }}
                >
                  {[0, 1].map((copy) =>
                    tickerItems.map((item) => (
                      <a
                        key={`${copy}-${item.id}`}
                        className="ticker-item"
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => openRelease(e, item)}
                        aria-hidden={copy === 1 ? true : undefined}
                        tabIndex={copy === 1 ? -1 : undefined}
                      >
                        <span
                          className="dot"
                          style={{ background: sourceColor(item.sourceId) ?? item.sourceColor }}
                          aria-hidden="true"
                        />
                        <span>{item.sourceLabel}</span>
                        <span className="readout">{item.version}</span>
                        <span suppressHydrationWarning>· {relativeDate(item.publishedAt)}</span>
                      </a>
                    ))
                  )}
                </div>
              </div>
              <span className="eyebrow live">Live feed</span>
              <button className="close" onClick={closeTicker} title="Cerrar" aria-label="Cerrar barra de estado">
                <X className="icon-3-5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {openItem && (
        <ReleasePanel
          key={openItem.id}
          item={openItem}
          color={sourceColor(openItem.sourceId) ?? openItem.sourceColor}
          isRead={readIds.has(openItem.id)}
          isSaved={savedIds.has(openItem.id)}
          onToggleSaved={() => toggleSaved(openItem)}
          onToggleRead={() => mark([openItem.id], !readIds.has(openItem.id))}
          onClose={closePanel}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>
            {toast.text}
          </span>
          {toast.undo && (
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              <Undo2 className="icon" />
              Deshacer
            </button>
          )}
        </div>
      )}

      {/* Mobile: bottom tab bar */}
      <nav className="bottomnav" aria-label="Navegación principal">
        <button className={view === "all" ? "active" : ""} onClick={() => go("all", source)}>
          <Layers className="icon-5" />
          Todo
        </button>
        <button className={view === "unread" ? "active" : ""} onClick={() => go("unread", source)}>
          <Inbox className="icon-5" />
          <NavBadge count={stats.unreadAll} />
          Sin leer
        </button>
        <button className={inSaved ? "active" : ""} onClick={() => go("saved")}>
          <Bookmark className="icon-5" />
          Guardados
        </button>
        <button className={view === "sources" ? "active" : ""} onClick={() => go("sources")}>
          <SlidersHorizontal className="icon-5" />
          Fuentes
        </button>
      </nav>
    </div>
  );
}

function PushRow({ status, onToggle }: { status: PushStatus; onToggle: () => void }) {
  if (status === "unsupported" || status === "checking") return null;
  const on = status === "on";
  const blocked = status === "denied";
  return (
    <button
      className="nav-item"
      onClick={onToggle}
      disabled={blocked || status === "busy"}
      title={pushTitle(status)}
      role="switch"
      aria-checked={on}
    >
      <span className="nav-icon-wrap">
        {blocked ? <BellOff className="icon" /> : <Bell className="icon" />}
      </span>
      <span className="label">{pushLabel(status)}</span>
      {!blocked && (
        <span className={`switch${on ? " on" : ""}`} aria-hidden="true">
          <span className="track" />
        </span>
      )}
    </button>
  );
}

function PushIconButton({ status, onToggle }: { status: PushStatus; onToggle: () => void }) {
  if (status === "unsupported" || status === "checking") return null;
  const blocked = status === "denied";
  return (
    <button
      className="icon-btn mobile-only"
      onClick={onToggle}
      disabled={blocked || status === "busy"}
      title={pushTitle(status)}
      aria-label={pushTitle(status)}
    >
      {blocked ? <BellOff className="icon" /> : <Bell className="icon" />}
      {status === "on" && <span className="pip" aria-hidden="true" />}
    </button>
  );
}
