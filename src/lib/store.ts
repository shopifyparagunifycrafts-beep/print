/** SQLite file on this PC, or Postgres when DATABASE_URL is set (the hosted app). SQL is written once, with "?" parameters. */
export type Query = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;
export interface Driver {
  kind: "sqlite" | "postgres";
  query: Query;
  transaction<T>(fn: (q: Query) => Promise<T>): Promise<T>;
}

const TABLES = /\b(skus|sku_channel|templates|template_versions|pos|po_lines|meta)\b/g;

/** Hosted tables are prefixed "ls_" so they can share a database with other apps. */
export const toPostgres = (sql: string) => {
  let n = 0;
  return sql.replace(TABLES, "ls_$1").replace(/\?/g, () => `$${++n}`);
};

async function sqlite(): Promise<Driver> {
  const { mkdirSync } = await import("node:fs");
  const path = await import("node:path");
  const { DatabaseSync } = await import("node:sqlite");
  const dir = process.env.LABEL_DATA_DIR || path.join(process.cwd(), "data");
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "labels.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const query = (async (sql: string, params: unknown[] = []) =>
    db.prepare(sql).all(...(params as (string | number)[])).map((r) => ({ ...r }))) as Query;
  // One connection: queue everything so no request lands inside another's transaction.
  let tail: Promise<unknown> = Promise.resolve();
  const queued = <T>(job: () => Promise<T>) => {
    const next = tail.then(job);
    tail = next.catch(() => {});
    return next;
  };
  return {
    kind: "sqlite",
    query: ((sql: string, params?: unknown[]) => queued(() => query(sql, params))) as Query,
    transaction: (fn) => queued(async () => {
      db.exec("BEGIN IMMEDIATE");
      try { const out = await fn(query); db.exec("COMMIT"); return out; }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    }),
  };
}

async function postgres(url: string): Promise<Driver> {
  const { default: pg } = await import("pg");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const ca = process.env.DATABASE_CA;
  const pool = new pg.Pool({ connectionString: url, max: 3, ssl: local ? false : ca ? { ca } : { rejectUnauthorized: false } });
  const on = (c: { query: (sql: string, params: unknown[]) => Promise<{ rows: unknown[] }> }) =>
    (async (sql: string, params: unknown[] = []) => (await c.query(toPostgres(sql), params)).rows) as Query;
  return {
    kind: "postgres",
    query: on(pool),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn(on(client));
        await client.query("COMMIT");
        return out;
      } catch (e) { await client.query("ROLLBACK"); throw e; }
      finally { client.release(); }
    },
  };
}

export function openDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url) return postgres(url);
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set in the Vercel project settings");
  return sqlite();
}
