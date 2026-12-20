import { readFile } from "node:fs/promises";
import { createServer as createHttpsServer } from "node:https";
import { join } from "node:path";
import { Pool } from "pg";
import { PostgresGitHubReviewQueue } from "@forgeiq/github";
import { createWebhookRequestHandler } from "./server.js";

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

async function applyMigrations(pool: Pool): Promise<void> {
  const directory = process.env.FORGEIQ_MIGRATIONS_DIR?.trim()
    ?? join(process.cwd(), "packages", "github", "migrations");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const fileName of ["001_github_review_queue.sql", "002_github_review_queue_fencing.sql"]) {
      const sql = await readFile(join(directory, fileName), "utf8");
      await client.query(sql);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const databaseUrl = requiredEnvironment("FORGEIQ_POSTGRES_URL");
const webhookSecret = requiredEnvironment("FORGEIQ_GITHUB_WEBHOOK_SECRET");
const port = Number(process.env.PORT ?? "3000");
if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be a valid TCP port.");
}
const maxBodyBytes = Number(process.env.FORGEIQ_WEBHOOK_MAX_BODY_BYTES ?? "1048576");
if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > 10_485_760) {
  throw new Error("FORGEIQ_WEBHOOK_MAX_BODY_BYTES must be between 1 and 10485760.");
}

const pool = new Pool({ connectionString: databaseUrl });
await applyMigrations(pool);
const queue = new PostgresGitHubReviewQueue(pool);
const handler = createWebhookRequestHandler({
  webhookSecret,
  queue,
  maxBodyBytes
});

const tlsCertificate = process.env.FORGEIQ_TLS_CERT_PATH?.trim();
const tlsKey = process.env.FORGEIQ_TLS_KEY_PATH?.trim();
const server = tlsCertificate && tlsKey
  ? createHttpsServer({
      cert: await readFile(tlsCertificate),
      key: await readFile(tlsKey)
    }, handler)
  : await import("node:http").then(({ createServer }) => createServer(handler));

server.listen(port, "0.0.0.0", () => {
  console.log(`ForgeIQ GitHub webhook receiver listening on port ${port}.`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}; shutting down.`);
  server.close();
  await pool.end();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
