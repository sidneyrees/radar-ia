import { getSql } from "./db";
import type { ReleaseSummary } from "./summary";

/**
 * Summaries already paid for, one per release and shared by all accounts. A row without content is
 * a claim: someone is generating it now, so a second tap or device does not pay for it again.
 */

type Sql = NonNullable<ReturnType<typeof getSql>>;

let ready: Promise<unknown> | null = null;

function ensureTable(sql: Sql): Promise<unknown> {
  ready ??= sql`
    CREATE TABLE IF NOT EXISTS release_summaries (
      item_id    TEXT PRIMARY KEY,
      content    JSONB,
      model      TEXT NOT NULL,
      claimed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `.catch((err: unknown) => {
    ready = null;
    throw err;
  });
  return ready;
}

async function connect(): Promise<Sql> {
  const sql = getSql();
  if (!sql) throw new Error("DATABASE_URL no configurada");
  await ensureTable(sql);
  return sql;
}

export async function getSummary(itemId: string): Promise<ReleaseSummary | null> {
  const sql = await connect();
  const rows = (await sql`
    SELECT content FROM release_summaries WHERE item_id = ${itemId}
  `) as Array<{ content: ReleaseSummary | null }>;
  return rows[0]?.content ?? null;
}

/** True if the caller has to generate it. A claim older than any request can last is up for grabs. */
export async function claimSummary(itemId: string, model: string): Promise<boolean> {
  const sql = await connect();
  const rows = await sql`
    INSERT INTO release_summaries (item_id, model) VALUES (${itemId}, ${model})
    ON CONFLICT (item_id) DO UPDATE SET claimed_at = now(), model = EXCLUDED.model
      WHERE release_summaries.content IS NULL AND release_summaries.claimed_at < now() - interval '90 seconds'
    RETURNING item_id
  `;
  return rows.length > 0;
}

export async function storeSummary(itemId: string, summary: ReleaseSummary): Promise<void> {
  const sql = await connect();
  await sql`UPDATE release_summaries SET content = ${JSON.stringify(summary)}::jsonb WHERE item_id = ${itemId}`;
}

export async function releaseClaim(itemId: string): Promise<void> {
  const sql = await connect();
  await sql`DELETE FROM release_summaries WHERE item_id = ${itemId} AND content IS NULL`;
}
