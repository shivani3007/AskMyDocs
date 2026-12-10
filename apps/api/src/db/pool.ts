import { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import { env } from "../config/env";

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

// An idle client erroring should be logged, not crash the whole process.
pool.on("error", (err) => {
  console.error("Unexpected Postgres pool error:", err);
});

/** Run a single parameterised query. ALWAYS use $1, $2... never string concatenation. */
export function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

/**
 * Run several queries atomically. Rolls back if anything throws.
 * Use it for: new document version (deactivate old + insert new),
 * document ingestion (insert chunks), and delete.
 *
 *   await withTransaction(async (client) => {
 *     await client.query("UPDATE documents SET is_active = FALSE WHERE ...");
 *     await client.query("INSERT INTO documents ...");
 *   });
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Used by /health and at startup. Also confirms pgvector is installed. */
export async function checkDb(): Promise<void> {
  await pool.query("SELECT 1");
  const ext = await pool.query("SELECT 1 FROM pg_extension WHERE extname = 'vector'");
  if (ext.rowCount === 0) {
    throw new Error("pgvector extension is not installed in this database");
  }
}

export async function closeDb(): Promise<void> {
  await pool.end();
}