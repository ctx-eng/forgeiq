import type { ReviewSeverity } from "@forgeiq/contracts";
import type { GitHubReviewCheckPolicy } from "@forgeiq/github";

export interface WorkerConfig {
  databaseUrl: string;
  publisherLogin: string;
  leaseMs: number;
  heartbeatIntervalMs: number;
  pollIntervalMs: number;
  retryDelayMs: number;
  maxAttempts: number;
  maxFiles: number;
  maxInlineComments: number;
  checkoutTimeoutMs: number;
  workerId: string;
  postgresPoolMax: number;
  postgresIdleTimeoutMs: number;
  postgresConnectionTimeoutMs: number;
  postgresStatementTimeoutMs: number;
  postgresSsl: "disable" | "require" | "no-verify";
  /**
   * Optional pull-request check-run policy. Undefined keeps check publishing
   * disabled, preserving the previous worker behavior.
   */
  checkPolicy: GitHubReviewCheckPolicy | undefined;
}

export function requiredEnvironment(environment: NodeJS.ProcessEnv, name: string): string {
  const value = environment[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

export function environmentInteger(
  environment: NodeJS.ProcessEnv,
  name: string,
  defaultValue: number,
  minimum: number,
  maximum: number
): number {
  const raw = environment[name]?.trim();
  if (!raw) return defaultValue;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

export function databaseSslConfiguration(environment: NodeJS.ProcessEnv): { rejectUnauthorized: boolean } | false {
  const mode = environment.FORGEIQ_POSTGRES_SSL?.trim().toLowerCase();
  if (!mode || mode === "disable" || mode === "false") return false;
  if (mode === "require" || mode === "true") return { rejectUnauthorized: true };
  if (mode === "no-verify") return { rejectUnauthorized: false };
  throw new Error("FORGEIQ_POSTGRES_SSL must be disable, require, true, or no-verify.");
}

const CHECK_SEVERITIES = new Set<ReviewSeverity>(["info", "low", "medium", "high", "critical"]);

function loadCheckPolicy(environment: NodeJS.ProcessEnv): GitHubReviewCheckPolicy | undefined {
  const mode = environment.FORGEIQ_WORKER_CHECK_POLICY?.trim().toLowerCase();
  const severity = environment.FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY?.trim().toLowerCase();
  if (!mode) {
    if (severity) {
      throw new Error("FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY requires FORGEIQ_WORKER_CHECK_POLICY=blocking.");
    }
    return undefined;
  }
  if (mode !== "advisory" && mode !== "blocking") {
    throw new Error("FORGEIQ_WORKER_CHECK_POLICY must be advisory or blocking.");
  }
  if (severity && mode !== "blocking") {
    throw new Error("FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY requires FORGEIQ_WORKER_CHECK_POLICY=blocking.");
  }
  if (severity && !CHECK_SEVERITIES.has(severity as ReviewSeverity)) {
    throw new Error("FORGEIQ_WORKER_CHECK_BLOCKING_SEVERITY must be one of info, low, medium, high, critical.");
  }
  return {
    mode,
    ...(severity ? { blockingSeverityThreshold: severity as ReviewSeverity } : {})
  };
}

export function loadWorkerConfig(environment: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const sslMode = environment.FORGEIQ_POSTGRES_SSL?.trim().toLowerCase();
  const postgresSsl: WorkerConfig["postgresSsl"] =
    !sslMode || sslMode === "disable" || sslMode === "false"
      ? "disable"
      : sslMode === "require" || sslMode === "true"
        ? "require"
        : sslMode === "no-verify"
          ? "no-verify"
          : (() => {
              throw new Error("FORGEIQ_POSTGRES_SSL must be disable, require, true, or no-verify.");
            })();
  const leaseMs = environmentInteger(environment, "FORGEIQ_WORKER_LEASE_MS", 120_000, 1_000, 3_600_000);
  const heartbeatIntervalMs = environmentInteger(
    environment,
    "FORGEIQ_WORKER_HEARTBEAT_MS",
    Math.max(1_000, Math.floor(leaseMs / 3)),
    1_000,
    leaseMs
  );
  const workerId = environment.FORGEIQ_WORKER_ID?.trim();
  if (workerId && !/^[A-Za-z0-9._:-]{1,128}$/.test(workerId)) {
    throw new Error("FORGEIQ_WORKER_ID must contain only letters, digits, dots, underscores, colons, and hyphens.");
  }
  const databaseUrl = requiredEnvironment(environment, "FORGEIQ_POSTGRES_URL");
  const publisherLogin = requiredEnvironment(environment, "FORGEIQ_GITHUB_APP_PUBLISHER_LOGIN");
  if (!/^[A-Za-z0-9-]{1,39}(?:\[bot\])?$/i.test(publisherLogin)) {
    throw new Error("FORGEIQ_GITHUB_APP_PUBLISHER_LOGIN must be a valid GitHub login.");
  }

  return {
    databaseUrl,
    publisherLogin,
    leaseMs,
    heartbeatIntervalMs,
    pollIntervalMs: environmentInteger(environment, "FORGEIQ_WORKER_POLL_INTERVAL_MS", 1_000, 50, 60_000),
    retryDelayMs: environmentInteger(environment, "FORGEIQ_WORKER_RETRY_DELAY_MS", 5_000, 0, 3600_000),
    maxAttempts: environmentInteger(environment, "FORGEIQ_WORKER_MAX_ATTEMPTS", 5, 1, 100),
    maxFiles: environmentInteger(environment, "FORGEIQ_WORKER_MAX_FILES", 10_000, 1, 100_000),
    maxInlineComments: environmentInteger(environment, "FORGEIQ_WORKER_MAX_INLINE_COMMENTS", 50, 1, 500),
    checkoutTimeoutMs: environmentInteger(environment, "FORGEIQ_WORKER_CHECKOUT_TIMEOUT_MS", 120_000, 1_000, 3_600_000),
    workerId: workerId ?? "",
    postgresPoolMax: environmentInteger(environment, "FORGEIQ_POSTGRES_POOL_MAX", 10, 1, 100),
    postgresIdleTimeoutMs: environmentInteger(environment, "FORGEIQ_POSTGRES_IDLE_TIMEOUT_MS", 30_000, 1_000, 600_000),
    postgresConnectionTimeoutMs: environmentInteger(environment, "FORGEIQ_POSTGRES_CONNECTION_TIMEOUT_MS", 10_000, 1_000, 120_000),
    postgresStatementTimeoutMs: environmentInteger(environment, "FORGEIQ_POSTGRES_STATEMENT_TIMEOUT_MS", 30_000, 1_000, 900_000),
    postgresSsl,
    checkPolicy: loadCheckPolicy(environment)
  };
}
