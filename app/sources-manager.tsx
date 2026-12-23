"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  FileText,
  GitBranch,
  Loader2,
  Pencil,
  Plus,
  Rss,
  Trash2,
  X,
} from "lucide-react";
import type { OnlyPrereleases, ReleaseItem, SourceRecord } from "@/lib/types";
import { relativeDate } from "@/lib/formatDate";
import { nextColor } from "@/lib/colors";

type Kind = "github" | "rss";

type Preview = {
  source: { kind: Kind; label: string; owner?: string; repo?: string; url?: string };
  sample: Array<{ title: string; version: string; publishedAt: string }>;
  stale: boolean;
  onlyPrereleases: boolean;
};

const KIND_LABEL: Record<SourceRecord["kind"], string> = {
  github: "GitHub releases",
  rss: "RSS / Atom",
  markdown: "Markdown",
};

function KindIcon({ kind }: { kind: SourceRecord["kind"] }) {
  if (kind === "github") return <GitBranch className="icon-3-5" />;
  if (kind === "rss") return <Rss className="icon-3-5" />;
  return <FileText className="icon-3-5" />;
}

function target(s: SourceRecord): string {
  if (s.kind === "github") return `${s.owner}/${s.repo}`;
  try {
    return new URL(s.url).hostname.replace(/^www\./, "");
  } catch {
    return s.url;
  }
}

/** What a source without items in the feed says about itself. */
function emptyReason(only: OnlyPrereleases | undefined): string {
  if (!only) return "nada en los últimos 3 meses";
  const scope = only.truncated ? "entre los últimos releases" : "en los últimos 3 meses";
  return `sin versiones estables ${scope} · ${only.hidden} prerelease${only.hidden === 1 ? " oculta" : "s ocultas"}`;
}

function PrereleaseSwitch({
  on,
  disabled,
  onToggle,
}: {
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="switch-btn switch-label"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      disabled={disabled}
    >
      <span className={`switch${on ? " on" : ""}`} aria-hidden="true">
        <span className="track" />
      </span>
      Incluir prereleases
    </button>
  );
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  if (res.status === 401) {
    window.location.replace("/login");
    throw new Error("Sesión vencida.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data as T;
}

export default function SourcesManager({
  sources,
  editable,
  items,
  onlyPrereleases,
  onChanged,
}: {
  sources: SourceRecord[];
  editable: boolean;
  items: ReleaseItem[];
  onlyPrereleases: Record<string, OnlyPrereleases>;
  onChanged: () => void;
}) {
  const [list, setList] = useState(sources);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setList(sources), [sources]);

  const feedStats = new Map<string, { count: number; newest: string }>();
  for (const it of items) {
    const st = feedStats.get(it.sourceId);
    if (!st) feedStats.set(it.sourceId, { count: 1, newest: it.publishedAt });
    else {
      st.count++;
      if (it.publishedAt > st.newest) st.newest = it.publishedAt;
    }
  }

  async function run(id: string, action: () => Promise<void>) {
    setBusyId(id);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  function replace(updated: SourceRecord) {
    setList((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }

  /** Applies the change at once and undoes it if the server refuses. */
  const patchNow = (s: SourceRecord, patch: { paused: boolean } | { notify: boolean }) =>
    run(s.id, async () => {
      replace({ ...s, ...patch });
      try {
        const { source } = await api<{ source: SourceRecord }>(`/api/sources/${encodeURIComponent(s.id)}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        replace(source);
      } catch (err) {
        replace(s);
        throw err;
      }
    });

  const remove = (s: SourceRecord) =>
    run(s.id, async () => {
      await api(`/api/sources/${encodeURIComponent(s.id)}`, { method: "DELETE" });
      setList((prev) => prev.filter((x) => x.id !== s.id));
      setConfirmId(null);
    });

  const save = (s: SourceRecord, patch: SourcePatch) =>
    run(s.id, async () => {
      const { source } = await api<{ source: SourceRecord }>(`/api/sources/${encodeURIComponent(s.id)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      replace(source);
      setEditingId(null);
    });

  const activeCount = list.filter((s) => !s.paused).length;

  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header-row">
          <div className="page-title-wrap">
            <h1 className="page-title">Fuentes</h1>
          </div>
          {editable && !adding && (
            <div className="page-actions">
              <button className="btn btn-default btn-sm" onClick={() => setAdding(true)}>
                <Plus className="icon" />
                Agregar fuente
              </button>
            </div>
          )}
        </div>
        <p className="page-sub">
          Qué sigue el feed. Una fuente pausada queda guardada pero no se consulta: no aparece en el feed ni
          en los avisos.
        </p>
        <div className="filter-row">
          <span className="count">
            <span className="readout">{activeCount}</span> activa{activeCount === 1 ? "" : "s"}
            {list.length > activeCount && <> · {list.length - activeCount} pausada{list.length - activeCount === 1 ? "" : "s"}</>}
          </span>
        </div>
      </div>

      {!editable && (
        <div className="notice" role="status">
          <AlertTriangle className="icon-3-5" />
          <span>La base de datos no está disponible: se muestran las fuentes por defecto, sin edición.</span>
        </div>
      )}

      {error && (
        <div className="form-error" role="alert">
          <AlertTriangle className="icon-3-5" />
          <span>{error}</span>
          <button className="icon-btn icon-btn-sm" onClick={() => setError(null)} aria-label="Cerrar">
            <X className="icon-3-5" />
          </button>
        </div>
      )}

      {adding && (
        <AddSourceForm
          usedColors={list.map((s) => s.color)}
          onCancel={() => setAdding(false)}
          onAdded={(s) => {
            setList((prev) => [...prev, s]);
            setAdding(false);
            onChanged();
          }}
        />
      )}

      {list.length === 0 ? (
        <div className="empty">
          <p className="t">No hay fuentes</p>
          <p className="d">Agregá un repo de GitHub o un feed RSS para empezar.</p>
        </div>
      ) : (
        <div className="feed">
          {list.map((s) => {
            const st = feedStats.get(s.id);
            const busy = busyId === s.id;
            if (editingId === s.id) {
              return (
                <EditRow
                  key={s.id}
                  source={s}
                  busy={busy}
                  onCancel={() => setEditingId(null)}
                  onSave={(patch) => save(s, patch)}
                />
              );
            }
            return (
              <div key={s.id} className={`source-row${s.paused ? " is-paused" : ""}`}>
                <span className="dot dot-lg" style={{ background: s.color }} aria-hidden="true" />
                <div className="source-main">
                  <div className="source-name">
                    {s.label}
                    {s.paused && <span className="badge badge-sm badge-outline">Pausada</span>}
                  </div>
                  <div className="source-meta">
                    <span className="kind" title={KIND_LABEL[s.kind]}>
                      <KindIcon kind={s.kind} />
                      {target(s)}
                    </span>
                    {!s.paused && (
                      <span suppressHydrationWarning>
                        {st ? `${st.count} en el feed · último ${relativeDate(st.newest)}` : emptyReason(onlyPrereleases[s.id])}
                      </span>
                    )}
                  </div>
                </div>

                {confirmId === s.id ? (
                  <div className="source-actions">
                    <span className="confirm-text">¿Quitar?</span>
                    <button className="btn btn-destructive btn-sm" onClick={() => remove(s)} disabled={busy}>
                      {busy ? <Loader2 className="icon spin" /> : <Trash2 className="icon" />}
                      Quitar
                    </button>
                    <button className="btn btn-outline btn-sm" onClick={() => setConfirmId(null)} disabled={busy}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  editable && (
                    <div className="source-actions">
                      {!s.paused && (
                        <button
                          className={`icon-btn${s.notify === false ? " is-muted" : ""}`}
                          onClick={() => patchNow(s, { notify: s.notify === false })}
                          disabled={busy}
                          aria-pressed={s.notify !== false}
                          title={s.notify === false ? "Sin avisos: activar" : "Con avisos: silenciar"}
                          aria-label={`Avisos de ${s.label}`}
                        >
                          {s.notify === false ? <BellOff className="icon" /> : <Bell className="icon" />}
                        </button>
                      )}
                      <button
                        className="switch-btn"
                        role="switch"
                        aria-checked={!s.paused}
                        onClick={() => patchNow(s, { paused: !s.paused })}
                        disabled={busy}
                        title={s.paused ? "Reanudar" : "Pausar"}
                        aria-label={s.paused ? `Reanudar ${s.label}` : `Pausar ${s.label}`}
                      >
                        <span className={`switch${s.paused ? "" : " on"}`} aria-hidden="true">
                          <span className="track" />
                        </span>
                      </button>
                      <button
                        className="icon-btn"
                        onClick={() => {
                          setConfirmId(null);
                          setEditingId(s.id);
                        }}
                        title="Editar"
                        aria-label={`Editar ${s.label}`}
                      >
                        <Pencil className="icon" />
                      </button>
                      <button
                        className="icon-btn icon-btn-danger"
                        onClick={() => {
                          setEditingId(null);
                          setConfirmId(s.id);
                        }}
                        title="Quitar"
                        aria-label={`Quitar ${s.label}`}
                      >
                        <Trash2 className="icon" />
                      </button>
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="page-foot">
        GitHub: sigue los releases del repo, sin prereleases (canary, beta, rc…) salvo que las incluyas. RSS/Atom: pegá la URL del feed o de la página que lo enlaza. Los
        cambios se ven en el feed enseguida; lo ya publicado por una fuente nueva no dispara avisos push. La
        campana silencia los avisos de una fuente sin sacarla del feed.
      </p>
    </div>
  );
}

type SourcePatch = { label: string; color: string; includePrereleases?: boolean };

function EditRow({
  source,
  busy,
  onCancel,
  onSave,
}: {
  source: SourceRecord;
  busy: boolean;
  onCancel: () => void;
  onSave: (patch: SourcePatch) => void;
}) {
  const [label, setLabel] = useState(source.label);
  const [color, setColor] = useState(source.color);
  const isGithub = source.kind === "github";
  const [prereleases, setPrereleases] = useState(isGithub && (source.includePrereleases ?? false));
  return (
    <form
      className="source-row is-editing"
      onSubmit={(e) => {
        e.preventDefault();
        if (!label.trim()) return;
        onSave({ label: label.trim(), color, ...(isGithub ? { includePrereleases: prereleases } : {}) });
      }}
    >
      <input
        type="color"
        className="color-input"
        value={color}
        onChange={(e) => setColor(e.target.value)}
        aria-label="Color"
      />
      <input
        className="input"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        maxLength={60}
        aria-label="Nombre"
        autoFocus
      />
      {isGithub && (
        <PrereleaseSwitch on={prereleases} disabled={busy} onToggle={() => setPrereleases((v) => !v)} />
      )}
      <div className="source-actions">
        <button className="btn btn-default btn-sm" type="submit" disabled={busy || !label.trim()}>
          {busy ? <Loader2 className="icon spin" /> : <Check className="icon" />}
          Guardar
        </button>
        <button className="btn btn-outline btn-sm" type="button" onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function AddSourceForm({
  usedColors,
  onCancel,
  onAdded,
}: {
  usedColors: string[];
  onCancel: () => void;
  onAdded: (s: SourceRecord) => void;
}) {
  const [kind, setKind] = useState<Kind>("github");
  const [input, setInput] = useState("");
  const [prereleases, setPrereleases] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [label, setLabel] = useState("");
  const [color, setColor] = useState(() => nextColor(usedColors));
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reset(nextKind: Kind = kind) {
    setKind(nextKind);
    setPreview(null);
    setError(null);
  }

  async function test(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;
    setBusy("preview");
    setError(null);
    setPreview(null);
    try {
      const p = await api<Preview>("/api/sources/preview", {
        method: "POST",
        body: JSON.stringify({ kind, input, includePrereleases: prereleases }),
      });
      setPreview(p);
      setLabel(p.source.label);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function add() {
    setBusy("save");
    setError(null);
    try {
      const { source } = await api<{ source: SourceRecord }>("/api/sources", {
        method: "POST",
        body: JSON.stringify({ kind, input, label, color, includePrereleases: prereleases }),
      });
      onAdded(source);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="card add-source">
      <div className="add-source-head">
        <h2 className="card-title">Agregar fuente</h2>
        <button className="icon-btn" onClick={onCancel} aria-label="Cerrar">
          <X className="icon" />
        </button>
      </div>

      <div className="filter-row" role="tablist" aria-label="Tipo de fuente">
        {(["github", "rss"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            className={`chip${kind === k ? " on" : ""}`}
            onClick={() => reset(k)}
          >
            <KindIcon kind={k} />
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>

      <form className="add-source-input" onSubmit={test}>
        <input
          className="input"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (preview) setPreview(null);
          }}
          placeholder={kind === "github" ? "owner/repo o URL del repo, ej. vercel/next.js" : "URL del feed o de la página, ej. https://blog.ejemplo.com/rss"}
          aria-label={kind === "github" ? "Repo de GitHub" : "URL del feed"}
          autoFocus
          spellCheck={false}
          autoCapitalize="off"
        />
        <button className="btn btn-outline" type="submit" disabled={!input.trim() || busy !== null}>
          {busy === "preview" ? <Loader2 className="icon spin" /> : null}
          Probar
        </button>
      </form>

      {kind === "github" && (
        <PrereleaseSwitch
          on={prereleases}
          disabled={busy !== null}
          onToggle={() => {
            setPrereleases((v) => !v);
            setPreview(null);
          }}
        />
      )}

      {error && (
        <div className="form-error" role="alert">
          <AlertTriangle className="icon-3-5" />
          <span>{error}</span>
        </div>
      )}

      {preview && (
        <>
          <div className="add-source-preview">
            <p className="eyebrow">Últimas entradas</p>
            <ul>
              {preview.sample.map((it, i) => (
                <li key={i}>
                  <span className="t">{it.title}</span>
                  <span className="readout" suppressHydrationWarning>
                    {relativeDate(it.publishedAt)}
                  </span>
                </li>
              ))}
            </ul>
            {preview.onlyPrereleases && (
              <p className="hint">
                Por ahora solo publica prereleases: no va a aparecer en el feed hasta que saque una versión
                estable, salvo que actives “Incluir prereleases”.
              </p>
            )}
            {preview.stale && !preview.onlyPrereleases && (
              <p className="hint">
                No publicó nada en los últimos 3 meses: no va a aparecer en el feed hasta que saque algo nuevo.
              </p>
            )}
          </div>

          <div className="add-source-fields">
            <input
              type="color"
              className="color-input"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              aria-label="Color"
            />
            <input
              className="input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={60}
              aria-label="Nombre"
              placeholder="Nombre"
            />
            <button className="btn btn-default" onClick={add} disabled={busy !== null || !label.trim()}>
              {busy === "save" ? <Loader2 className="icon spin" /> : <Plus className="icon" />}
              Agregar
            </button>
          </div>
        </>
      )}
    </div>
  );
}
