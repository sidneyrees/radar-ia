import { neon } from "@neondatabase/serverless";

/** Neon over HTTP. Null when DATABASE_URL is not set (local dev without a database). */
export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  return neon(url);
}

export function dbConfigured(): boolean {
  return !!process.env.DATABASE_URL;
}
