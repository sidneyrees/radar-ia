import { getSql } from "./db";
import { DEFAULT_SOURCES } from "./sources";
import type { Source, SourceKind, SourceRecord } from "./types";

/**
 * Sources live in Neon (`sources` table). The table is created and seeded with DEFAULT_SOURCES the
 * first time it is missing, so deleting every source later does not bring the defaults back.
 * Without DATABASE_URL (or if the database is down) the app falls back to DEFAULT_SOURCES,
 * read-only.
 */

type Sql = NonNullable<ReturnType<typeof getSql>>;

type Row = {
  id: string;
  kind: SourceKind;
  label: string;
  color: string;
  config: Record<string, unknown>;
  paused: boolean;
};

let ready: Promise<void> | null = null;

function ensureTable(sql: Sql): Promise<void> {
  ready ??= (async () => {
    const [{ t }] = (await sql`SELECT to_regclass('public.sources') AS t`) as Array<{ t: string | null }>;
    if (t) return;
    await sql`
      CREATE TABLE IF NOT EXISTS sources (
        id         TEXT PRIMARY KEY,
        kind       TEXT NOT NULL CHECK (kind IN ('github', 'rss', 'markdown')),
        label      TEXT NOT NULL,
        color      TEXT NOT NULL,
        config     JSONB NOT NULL DEFAULT '{}'::jsonb,
        paused     BOOLEAN NOT NULL DEFAULT false,
        position   INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    for (const [i, s] of DEFAULT_SOURCES.entries()) {
      await sql`
        INSERT INTO sources (id, kind, label, color, config, position)
        VALUES (${s.id}, ${s.kind}, ${s.label}, ${s.color}, ${JSON.stringify(configOf(s))}::jsonb, ${i})
        ON CONFLICT (id) DO NOTHING
      `;
    }
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

/** Everything except the shared columns goes in `config`. */
function configOf(s: Source): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { kind, id, label, color, ...config } = s;
  return config;
}

function fromRow(r: Row): SourceRecord {
  return { ...r.config, kind: r.kind, id: r.id, label: r.label, color: r.color, paused: r.paused } as SourceRecord;
}

export type SourceList = { sources: SourceRecord[]; editable: boolean };

/** All sources, paused included, in display order. Never throws: falls back to the defaults. */
export async function listSources(): Promise<SourceList> {
  const sql = getSql();
  const fallback = { sources: DEFAULT_SOURCES.map((s) => ({ ...s, paused: false })), editable: false };
  if (!sql) return fallback;
  try {
    await ensureTable(sql);
    const rows = (await sql`
      SELECT id, kind, label, color, config, paused FROM sources ORDER BY position, created_at
    `) as Row[];
    return { sources: rows.map(fromRow), editable: true };
  } catch (err) {
    console.error("listSources: falling back to defaults", err);
    return fallback;
  }
}

export async function activeSources(): Promise<SourceRecord[]> {
  return (await listSources()).sources.filter((s) => !s.paused);
}

function requireSql(): Sql {
  const sql = getSql();
  if (!sql) throw new Error("La base de datos no está configurada (DATABASE_URL).");
  return sql;
}

function slugify(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "fuente"
  );
}

/** Inserts a new source at the end; the id is derived from the label and made unique. */
export async function createSource(input: Omit<Source, "id">): Promise<SourceRecord> {
  const sql = requireSql();
  await ensureTable(sql);
  const base = slugify(input.label);
  const taken = new Set(
    ((await sql`SELECT id FROM sources WHERE id = ${base} OR id LIKE ${base + "-%"}`) as Array<{ id: string }>).map(
      (r) => r.id
    )
  );
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;

  const source = { ...input, id } as Source;
  const rows = (await sql`
    INSERT INTO sources (id, kind, label, color, config, position)
    VALUES (
      ${id}, ${source.kind}, ${source.label}, ${source.color}, ${JSON.stringify(configOf(source))}::jsonb,
      (SELECT COALESCE(MAX(position), -1) + 1 FROM sources)
    )
    RETURNING id, kind, label, color, config, paused
  `) as Row[];
  return fromRow(rows[0]);
}

export async function updateSource(
  id: string,
  patch: { label?: string; color?: string; paused?: boolean; includePrereleases?: boolean; notify?: boolean }
): Promise<SourceRecord | null> {
  const sql = requireSql();
  await ensureTable(sql);
  // JSON.stringify leaves undefined out, so an option that is not in the patch is not touched.
  const githubConfig = JSON.stringify({ includePrereleases: patch.includePrereleases });
  const config = JSON.stringify({ notify: patch.notify });
  const rows = (await sql`
    UPDATE sources SET
      label = COALESCE(${patch.label ?? null}, label),
      color = COALESCE(${patch.color ?? null}, color),
      paused = COALESCE(${patch.paused ?? null}::boolean, paused),
      config = config || ${config}::jsonb
        || CASE WHEN kind = 'github' THEN ${githubConfig}::jsonb ELSE '{}'::jsonb END,
      updated_at = now()
    WHERE id = ${id}
    RETURNING id, kind, label, color, config, paused
  `) as Row[];
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function deleteSource(id: string): Promise<boolean> {
  const sql = requireSql();
  await ensureTable(sql);
  const rows = (await sql`DELETE FROM sources WHERE id = ${id} RETURNING id`) as Array<{ id: string }>;
  return rows.length > 0;
}

export { nextColor } from "./colors";
