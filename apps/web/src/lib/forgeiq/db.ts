import { Pool, PoolClient } from "pg";
import { getPostgresUrl, isDatabaseConfigured } from "./config";
import { ForgeIQServiceError } from "./errors";

declare global {
  // eslint-disable-next-line no-var
  var __forgeiqPool: Pool | null | undefined;
}

export function assertServerRuntime(): void {
  if (typeof window !== "undefined") {
    throw new Error("ForgeIQ server integration modules must never be imported by client components.");
  }
}

/**
 * Returns the shared pool, or null when no database is configured. The pool is
 * recreated after a fatal connection error so a restarted database recovers.
 */
export function getPool(): Pool | null {
  assertServerRuntime();
  if (!isDatabaseConfigured()) return null;
  if (globalThis.__forgeiqPool) return globalThis.__forgeiqPool;

  const pool = new Pool({
    connectionString: getPostgresUrl() ?? undefined,
    max: 6,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 15_000,
    query_timeout: 17_000,
    application_name: "forgeiq-web",
  });

  pool.on("error", (error) => {
    console.error(JSON.stringify({ level: "error", component: "forgeiq.db", message: "idle client error", error: error.message }));
    globalThis.__forgeiqPool = undefined;
  });

  globalThis.__forgeiqPool = pool;
  return pool;
}

/** Returns a pool or throws a typed error the API boundary can translate. */
export function requirePool(): Pool {
  const pool = getPool();
  if (!pool) {
    throw new ForgeIQServiceError(
      "DATABASE_NOT_CONFIGURED",
      "FORGEIQ_POSTGRES_URL (or DATABASE_URL) is not configured, so live ForgeIQ data is unavailable."
    );
  }
  return pool;
}

/**
 * Runs `fn` inside a single PostgreSQL transaction on a dedicated client.
 * All business mutations and audit writes in `fn` share the transaction, so they
 * commit or roll back together. The client is always released.
 */
export async function withTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      // Swallow rollback failures; the original error is what matters.
    });
    throw error;
  } finally {
    client.release();
  }
}

export async function checkDatabaseReachable(timeoutMs = 3_000): Promise<{ reachable: boolean; error?: string }> {
  const pool = getPool();
  if (!pool) return { reachable: false };
  try {
    await Promise.race([
      pool.query("SELECT 1"),
      new Promise((_, reject) => setTimeout(() => reject(new Error("database health check timed out")), timeoutMs)),
    ]);
    return { reachable: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown database error";
    return { reachable: false, error: message };
  }
}

/** Maps low-level driver errors (connection refused, missing relation) to the service error contract. */
export function asDatabaseError(error: unknown): ForgeIQServiceError {
  if (error instanceof ForgeIQServiceError) return error;
  const code = (error as { code?: string } | null)?.code;
  if (code === "42P01") {
    return new ForgeIQServiceError(
      "DATABASE_UNAVAILABLE",
      "A ForgeIQ table is missing. Apply the ForgeIQ PostgreSQL migrations before using live data.",
      { cause: error, details: { pgCode: code } }
    );
  }
  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "ETIMEDOUT" || code === "57P01" || code === "53300" || code === "08P01") {
    return new ForgeIQServiceError("DATABASE_UNAVAILABLE", "The ForgeIQ PostgreSQL database is not reachable.", {
      cause: error,
      details: { pgCode: code },
    });
  }
  return new ForgeIQServiceError("DATABASE_UNAVAILABLE", "A database operation failed.", { cause: error });
}

export async function closePool(): Promise<void> {
  const pool = globalThis.__forgeiqPool;
  globalThis.__forgeiqPool = undefined;
  if (pool) await pool.end();
}
