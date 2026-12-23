import { getSql } from "./db";
import type { ReleaseItem } from "./types";

/**
 * Releases saved for later, per user. Keeps a copy of the item and its notes: the feed only holds
 * the last 5 per source and 3 months, and a saved release must outlive both.
 */

type Sql = NonNullable<ReturnType<typeof getSql>>;

let ready: Promise<unknown> | null = null;

function ensureTable(sql: Sql): Promise<unknown> {
  ready ??= sql`
    CREATE TABLE IF NOT EXISTS saved_items (
      user_email TEXT NOT NULL,
      item_id    TEXT NOT NULL,
      item       JSONB NOT NULL,
      notes      TEXT NOT NULL,
      saved_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      removed_at TIMESTAMPTZ,
      PRIMARY KEY (user_email, item_id)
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

export async function listSaved(email: string): Promise<ReleaseItem[]> {
  const sql = await connect();
  const rows = (await sql`
    SELECT item FROM saved_items WHERE user_email = ${email} AND removed_at IS NULL ORDER BY saved_at DESC
  `) as Array<{ item: ReleaseItem }>;
  return rows.map((r) => r.item);
}

export async function saveItem(email: string, item: ReleaseItem, notes: string): Promise<void> {
  const sql = await connect();
  await sql`
    INSERT INTO saved_items (user_email, item_id, item, notes)
    VALUES (${email}, ${item.id}, ${JSON.stringify(item)}::jsonb, ${notes})
    ON CONFLICT (user_email, item_id) DO UPDATE SET removed_at = NULL
  `;
}

/** Brings back something removed recently, which the feed may not have anymore. */
export async function restoreItem(email: string, itemId: string): Promise<boolean> {
  const sql = await connect();
  const rows = await sql`
    UPDATE saved_items SET removed_at = NULL WHERE user_email = ${email} AND item_id = ${itemId} RETURNING item_id
  `;
  return rows.length > 0;
}

/** Hides it now and deletes it for good a month later, so it can be undone. */
export async function removeItem(email: string, itemId: string): Promise<void> {
  const sql = await connect();
  await sql`UPDATE saved_items SET removed_at = now() WHERE user_email = ${email} AND item_id = ${itemId}`;
  await sql`DELETE FROM saved_items WHERE user_email = ${email} AND removed_at < now() - interval '30 days'`;
}

export async function getSavedNotes(email: string, itemId: string): Promise<string | null> {
  const sql = await connect();
  const rows = (await sql`
    SELECT notes FROM saved_items WHERE user_email = ${email} AND item_id = ${itemId}
  `) as Array<{ notes: string }>;
  return rows[0]?.notes ?? null;
}

export async function listSavedNotes(email: string): Promise<Array<{ id: string; notes: string }>> {
  const sql = await connect();
  return (await sql`
    SELECT item_id AS id, notes FROM saved_items WHERE user_email = ${email} AND removed_at IS NULL
  `) as Array<{ id: string; notes: string }>;
}
