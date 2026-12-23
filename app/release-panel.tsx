"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Bookmark, Check, ExternalLink, Loader2, Undo2, X } from "lucide-react";
import type { ReleaseSummary } from "@/lib/summary";
import type { ReleaseItem } from "@/lib/types";
import { relativeDate } from "@/lib/formatDate";
import ReleaseSummaryBox from "./release-summary";

const Notes = dynamic(() => import("./notes"), { ssr: false, loading: () => <Loading /> });

function Loading() {
  return (
    <p className="panel-loading" role="status">
      <Loader2 className="icon spin" /> Cargando notas…
    </p>
  );
}

/** Notas completas de un lanzamiento. Montar con key={item.id}. */
export default function ReleasePanel({
  item,
  color,
  isRead,
  isSaved,
  onToggleSaved,
  onToggleRead,
  onClose,
}: {
  item: ReleaseItem;
  color: string;
  isRead: boolean;
  isSaved: boolean;
  onToggleSaved: () => void;
  onToggleRead: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [loaded, setLoaded] = useState<{ notes: string; summary: ReleaseSummary | null; canSummarize: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    closeButton.current?.focus(); // By default it would be "Guardar": Enter must not toggle it.
    return () => el?.close();
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/notes?${new URLSearchParams({ source: item.sourceId, item: item.id })}`, {
      credentials: "same-origin",
      signal: abort.signal,
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) setLoaded({ notes: data.notes, summary: data.summary ?? null, canSummarize: data.canSummarize === true });
        else setError(data.error || "No se pudieron cargar las notas.");
      })
      .catch(() => {
        if (!abort.signal.aborted) setError("No se pudieron cargar las notas. Revisá la conexión.");
      });
    return () => abort.abort();
  }, [item.sourceId, item.id]);

  return (
    <dialog
      ref={dialog}
      className="panel"
      aria-labelledby="panel-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="panel-inner">
        <header className="panel-head">
          <div className="release-meta">
            <span className="source">
              <span className="dot" style={{ background: color }} aria-hidden="true" />
              {item.sourceLabel}
            </span>
            {item.version && <span className="badge badge-sm badge-outline badge-mono">{item.version}</span>}
            <span className="readout">{relativeDate(item.publishedAt)}</span>
            <button
              className={`icon-btn panel-save${isSaved ? " is-saved" : ""}`}
              onClick={onToggleSaved}
              aria-pressed={isSaved}
              aria-label="Guardar para después"
              title={isSaved ? "Quitar de Guardados" : "Guardar para después"}
            >
              <Bookmark className="icon" />
            </button>
            <button ref={closeButton} className="icon-btn panel-close" onClick={onClose} aria-label="Cerrar" title="Cerrar">
              <X className="icon" />
            </button>
          </div>
          <h2 id="panel-title" className="panel-title">
            {item.title}
          </h2>
        </header>

        <div className="panel-body">
          {error ? (
            <>
              <p className="panel-error" role="alert">{error}</p>
              <p>{item.excerpt}</p>
            </>
          ) : loaded === null ? (
            <Loading />
          ) : loaded.notes.trim() ? (
            <>
              {(loaded.summary || loaded.canSummarize) && <ReleaseSummaryBox item={item} initial={loaded.summary} />}
              <Notes markdown={loaded.notes} baseUrl={item.url} />
            </>
          ) : (
            <p className="panel-loading">Sin descripción publicada.</p>
          )}
        </div>

        <footer className="panel-foot">
          <button className="btn btn-outline btn-sm" onClick={onToggleRead}>
            {isRead ? <Undo2 className="icon" /> : <Check className="icon" />}
            {isRead ? "Marcar como no leído" : "Marcar como leído"}
          </button>
          <a className="btn btn-default btn-sm" href={item.url} target="_blank" rel="noopener noreferrer">
            Ver original
            <ExternalLink className="icon" />
          </a>
        </footer>
      </div>
    </dialog>
  );
}
