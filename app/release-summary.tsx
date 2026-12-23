"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Loader2, Sparkles, TriangleAlert } from "lucide-react";
import type { ReleaseSummary } from "@/lib/summary";
import type { ReleaseItem } from "@/lib/types";

const Notes = dynamic(() => import("./notes"), { ssr: false });

const bullets = (lines: string[]) => lines.map((line) => `- ${line}`).join("\n");

/** Resumen en español. Generarlo cuesta plata: solo se pide al tocar "Resumir". */
export default function ReleaseSummaryBox({ item, initial }: { item: ReleaseItem; initial: ReleaseSummary | null }) {
  const [summary, setSummary] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/summary", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: item.sourceId, item: item.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setSummary(data.summary);
      else setError(data.error || "No se pudo generar el resumen. Probá de nuevo.");
    } catch {
      setError("No se pudo generar el resumen. Revisá la conexión.");
    }
    setLoading(false);
  }

  return (
    <div className="ai-summary" aria-live="polite" aria-busy={loading}>
      {summary ? (
        <section className="ai-summary-box" aria-label="Resumen">
          <h3 className="ai-summary-title">
            <Sparkles className="icon" /> Resumen con IA
          </h3>
          <Notes markdown={summary.overview} baseUrl={item.url} />
          {summary.breaking.length > 0 ? (
            <div className="ai-summary-breaking">
              <h4>
                <TriangleAlert className="icon" /> Puede romper algo
              </h4>
              <Notes markdown={bullets(summary.breaking)} baseUrl={item.url} />
            </div>
          ) : (
            <p className="ai-summary-none">Las notas no mencionan cambios incompatibles.</p>
          )}
          {summary.highlights.length > 0 && <Notes markdown={bullets(summary.highlights)} baseUrl={item.url} />}
        </section>
      ) : (
        <>
          <button className="btn btn-outline btn-sm" onClick={generate} disabled={loading}>
            {loading ? <Loader2 className="icon spin" /> : <Sparkles className="icon" />}
            {loading ? "Resumiendo…" : "Resumir"}
          </button>
          {error && <p className="panel-error" role="alert">{error}</p>}
        </>
      )}
    </div>
  );
}
