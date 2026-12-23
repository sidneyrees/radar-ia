import Anthropic from "@anthropic-ai/sdk";
import { guardApi, sessionUser } from "@/lib/auth/session";
import { findNotes } from "@/lib/itemNotes";
import { SUMMARY_MODEL, summariesConfigured, summarize } from "@/lib/summarize";
import { MAX_NOTES_CHARS } from "@/lib/summary";
import { claimSummary, getSummary, releaseClaim, storeSummary } from "@/lib/summaryStore";

export const maxDuration = 60;

const fail = (status: number, error: string) => Response.json({ error }, { status });

function explain(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return "La clave de Anthropic no es válida o no tiene permiso.";
  }
  if (err instanceof Anthropic.RateLimitError) return "Se llegó al límite de uso de Anthropic. Probá en un rato.";
  // The API also reports an account without credit as a 400: the reason is in the log.
  if (err instanceof Anthropic.BadRequestError) return "Anthropic rechazó el pedido. Revisá el crédito de la cuenta.";
  return "No se pudo generar el resumen. Probá de nuevo.";
}

/** Body: { source, item } (ids). Returns the stored summary, or generates it once and stores it. */
export async function POST(request: Request) {
  const denied = await guardApi(request);
  if (denied) return denied;
  const user = (await sessionUser(request))!;
  const body = (await request.json().catch(() => null)) as { source?: unknown; item?: unknown } | null;
  if (typeof body?.source !== "string" || typeof body.item !== "string") return fail(400, "Datos inválidos.");
  const { source, item } = body as { source: string; item: string };

  let claimed = false;
  try {
    const stored = await getSummary(item);
    if (stored) return Response.json({ summary: stored });
    if (!summariesConfigured()) return fail(503, "Los resúmenes no están configurados: falta ANTHROPIC_API_KEY.");

    const found = await findNotes(user.email, source, item);
    if ("error" in found) return fail(found.status, found.error);
    if (!found.notes.trim()) return fail(422, "Este lanzamiento no tiene notas para resumir.");
    if (found.notes.length > MAX_NOTES_CHARS) return fail(422, "Las notas son demasiado largas para resumirlas.");

    claimed = await claimSummary(item, SUMMARY_MODEL);
    if (!claimed) {
      const justStored = await getSummary(item);
      return justStored
        ? Response.json({ summary: justStored })
        : fail(409, "Ya se está generando. Probá de nuevo en unos segundos.");
    }

    const summary = await summarize(found.notes);
    // It is already paid for: show it even if it could not be stored.
    await storeSummary(item, summary).catch((err) => console.error("storeSummary", err));
    return Response.json({ summary });
  } catch (err) {
    console.error("POST /api/summary", err);
    if (claimed) await releaseClaim(item).catch(() => {});
    return fail(502, explain(err));
  }
}
