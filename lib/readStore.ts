import { getSql } from "./db";

/** Read items per user, so every device of the same account shows the same thing. */

type Sql = NonNullable<ReturnType<typeof getSql>>;

let ready: Promise<unknown> | null = null;

function ensureTable(sql: Sql): Promise<unknown> {
  ready ??= sql`
    CREATE TABLE IF NOT EXISTS read_items (
      user_email TEXT NOT NULL,
      item_id    TEXT NOT NULL,
      read_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_email, item_id)
    )
  `.catch((err: unknown) => {
    ready = null;
    throw err;
  });
  return ready;
}

function requireSql(): Sql {
  const sql = getSql();
  if (!sql) throw new Error("DATABASE_URL no configurada");
  return sql;
}

export async function getReadIds(email: string): Promise<string[]> {
  const sql = requireSql();
  await ensureTable(sql);
  const rows = (await sql`SELECT item_id FROM read_items WHERE user_email = ${email}`) as Array<{
    item_id: string;
  }>;
  return rows.map((r) => r.item_id);
}

export async function saveRead(email: string, read: string[], unread: string[]): Promise<void> {
  const sql = requireSql();
  await ensureTable(sql);
  if (read.length > 0) {
    await sql`
      INSERT INTO read_items (user_email, item_id)
      SELECT ${email}, unnest(${read}::text[])
      ON CONFLICT DO NOTHING
    `;
  }
  if (unread.length > 0) {
    await sql`DELETE FROM read_items WHERE user_email = ${email} AND item_id = ANY(${unread}::text[])`;
  }
  // The feed only goes back 3 months, so anything read before that is no longer shown.
  await sql`DELETE FROM read_items WHERE user_email = ${email} AND read_at < now() - interval '4 months'`;
}
