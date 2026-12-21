import { appendFile } from "node:fs/promises";
import { Pool } from "pg";
import { PostgresGitHubReviewQueue } from "@forgeiq/github";
import type { GitHubReviewRetentionArchiveBatch } from "@forgeiq/github";
import { databaseSslConfiguration, environmentInteger, requiredEnvironment } from "./config.js";

/**
 * Operator-run queue retention. Defaults to a dry run; pass --apply to delete.
 *
 * Usage:
 *   node dist/retention-cli.js [--apply] [--operator <id>]
 *     [--retention-days <n>] [--dead-letter-days <n>] [--delivery-days <n>]
 *     [--batch-size <n>] [--max-batches <n>] [--archive-file <path>]
 *
 * Environment: FORGEIQ_POSTGRES_URL (required), FORGEIQ_POSTGRES_SSL,
 * FORGEIQ_POSTGRES_POOL_MAX, FORGEIQ_POSTGRES_IDLE_TIMEOUT_MS,
 * FORGEIQ_POSTGRES_CONNECTION_TIMEOUT_MS, FORGEIQ_POSTGRES_STATEMENT_TIMEOUT_MS,
 * FORGEIQ_RETENTION_OPERATOR.
 */

function parseArgs(argv: string[]): {
  apply: boolean;
  operator?: string;
  retentionDays?: number;
  deadLetterDays?: number;
  deliveryDays?: number;
  batchSize?: number;
  maxBatches?: number;
  archiveFile?: string;
} {
  const options: ReturnType<typeof parseArgs> = { apply: false };
  const integer = (name: string, value: string | undefined): number => {
    if (value === undefined) throw new Error(`Missing value for ${name}.`);
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1) throw new Error(`${name} must be a positive integer.`);
    return parsed;
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const value = argv[index + 1];
    switch (token) {
      case "--apply":
        options.apply = true;
        break;
      case "--operator":
        if (!value) throw new Error("Missing value for --operator.");
        options.operator = value;
        index += 1;
        break;
      case "--retention-days":
        options.retentionDays = integer(token, value);
        index += 1;
        break;
      case "--dead-letter-days":
        options.deadLetterDays = integer(token, value);
        index += 1;
        break;
      case "--delivery-days":
        options.deliveryDays = integer(token, value);
        index += 1;
        break;
      case "--batch-size":
        options.batchSize = integer(token, value);
        index += 1;
        break;
      case "--max-batches":
        options.maxBatches = integer(token, value);
        index += 1;
        break;
      case "--archive-file":
        if (!value) throw new Error("Missing value for --archive-file.");
        options.archiveFile = value;
        index += 1;
        break;
      default:
        throw new Error(`Unknown argument: ${token ?? ""}`);
    }
  }
  return options;
}

const args = parseArgs(process.argv.slice(2));
const operator = args.operator
  ?? process.env.FORGEIQ_RETENTION_OPERATOR?.trim()
  ?? process.env.USER?.trim()
  ?? undefined;

const pool = new Pool({
  connectionString: requiredEnvironment(process.env, "FORGEIQ_POSTGRES_URL"),
  ssl: databaseSslConfiguration(process.env),
  max: environmentInteger(process.env, "FORGEIQ_POSTGRES_POOL_MAX", 4, 1, 100),
  idleTimeoutMillis: environmentInteger(process.env, "FORGEIQ_POSTGRES_IDLE_TIMEOUT_MS", 30_000, 1_000, 600_000),
  connectionTimeoutMillis: environmentInteger(process.env, "FORGEIQ_POSTGRES_CONNECTION_TIMEOUT_MS", 10_000, 1_000, 120_000),
  options: `--statement_timeout=${environmentInteger(process.env, "FORGEIQ_POSTGRES_STATEMENT_TIMEOUT_MS", 30_000, 1_000, 900_000)}`
});

try {
  const queue = new PostgresGitHubReviewQueue(pool);
  const archiveFile = args.archiveFile;
  const report = await queue.runRetention({
    dryRun: !args.apply,
    ...(operator ? { operator } : {}),
    ...(args.retentionDays !== undefined ? { completedJobRetentionDays: args.retentionDays } : {}),
    ...(args.deadLetterDays !== undefined ? { deadLetterRetentionDays: args.deadLetterDays } : {}),
    ...(args.deliveryDays !== undefined ? { deliveryRetentionDays: args.deliveryDays } : {}),
    ...(args.batchSize !== undefined ? { batchSize: args.batchSize } : {}),
    ...(args.maxBatches !== undefined ? { maxBatches: args.maxBatches } : {}),
    ...(archiveFile
      ? {
          archive: async (batch: GitHubReviewRetentionArchiveBatch) => {
            await appendFile(
              archiveFile,
              `${JSON.stringify({ archivedAt: new Date().toISOString(), category: batch.category, rows: batch.rows })}\n`,
              "utf8"
            );
          }
        }
      : {})
  });
  console.log(JSON.stringify({ event: "queue_retention_report", ...report }));
  if (report.truncated) {
    console.error("Retention stopped at --max-batches; rerun to continue deleting remaining rows.");
    process.exitCode = 2;
  }
} finally {
  await pool.end();
}
