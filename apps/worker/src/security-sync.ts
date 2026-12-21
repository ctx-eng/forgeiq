import type { Pool } from "pg";
import type { ReviewSeverity } from "@forgeiq/contracts";
import { createGitHubInstallationToken } from "@forgeiq/github";
import {
  PostgresSecurityFindingsStore,
  syncRepositorySecurityAlerts,
  type SecurityAlertProvider
} from "@forgeiq/security";
import { environmentInteger } from "./config.js";

const ALERT_PROVIDERS: readonly SecurityAlertProvider[] = ["dependabot", "code-scanning", "secret-scanning"];
const SEVERITIES = new Set<ReviewSeverity>(["info", "low", "medium", "high", "critical"]);

export interface WorkerSecuritySyncConfig {
  /** Repository identifiers in "owner/name" form. */
  repos: string[];
  intervalMs: number;
  providers: SecurityAlertProvider[];
  gateSeverity?: ReviewSeverity;
  /**
   * OPS-004 permission isolation: when set, the sweep authenticates with the
   * token in this env var (e.g. a read-only PAT) instead of minting an
   * installation token from the write-capable GitHub App.
   */
  tokenEnv?: string;
  /** GitHub App installation ID; required unless tokenEnv is set. */
  installationId?: number;
}

/** Returns undefined when periodic security sync is disabled (default). */
export function loadWorkerSecuritySyncConfig(
  environment: NodeJS.ProcessEnv = process.env
): WorkerSecuritySyncConfig | undefined {
  const enabled = environment.FORGEIQ_SECURITY_SYNC_ENABLED?.trim().toLowerCase();
  if (!enabled || enabled === "false" || enabled === "0") return undefined;
  if (enabled !== "true" && enabled !== "1" && enabled !== "yes") {
    throw new Error("FORGEIQ_SECURITY_SYNC_ENABLED must be true, false, 1, 0, or yes.");
  }
  const reposRaw = environment.FORGEIQ_SECURITY_SYNC_REPOS?.trim();
  if (!reposRaw) throw new Error("FORGEIQ_SECURITY_SYNC_REPOS is required when FORGEIQ_SECURITY_SYNC_ENABLED is set.");
  const repos = reposRaw.split(",").map((r) => r.trim()).filter(Boolean);
  for (const repo of repos) {
    if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
      throw new Error(`Invalid repository '${repo}' in FORGEIQ_SECURITY_SYNC_REPOS; expected owner/name.`);
    }
  }
  if (repos.length === 0) throw new Error("FORGEIQ_SECURITY_SYNC_REPOS must list at least one owner/name.");

  const providersRaw = environment.FORGEIQ_SECURITY_SYNC_PROVIDERS?.trim();
  let providers: SecurityAlertProvider[] | undefined;
  if (providersRaw) {
    providers = providersRaw.split(",").map((p) => p.trim()).filter(Boolean) as SecurityAlertProvider[];
    for (const p of providers) {
      if (!ALERT_PROVIDERS.includes(p)) {
        throw new Error(`Unknown provider '${p}' in FORGEIQ_SECURITY_SYNC_PROVIDERS; expected ${ALERT_PROVIDERS.join(", ")}.`);
      }
    }
  }

  const gateRaw = environment.FORGEIQ_SECURITY_SYNC_GATE_SEVERITY?.trim().toLowerCase();
  if (gateRaw && !SEVERITIES.has(gateRaw as ReviewSeverity)) {
    throw new Error("FORGEIQ_SECURITY_SYNC_GATE_SEVERITY must be one of info, low, medium, high, critical.");
  }

  const tokenEnv = environment.FORGEIQ_SECURITY_SYNC_TOKEN_ENV?.trim() || undefined;
  const installationIdRaw = environment.FORGEIQ_SECURITY_SYNC_INSTALLATION_ID?.trim();
  let installationId: number | undefined;
  if (installationIdRaw) {
    installationId = Number(installationIdRaw);
    if (!Number.isSafeInteger(installationId) || installationId < 1) {
      throw new Error("FORGEIQ_SECURITY_SYNC_INSTALLATION_ID must be a positive integer.");
    }
  }
  if (!tokenEnv && installationId === undefined) {
    throw new Error(
      "FORGEIQ_SECURITY_SYNC_TOKEN_ENV or FORGEIQ_SECURITY_SYNC_INSTALLATION_ID is required when FORGEIQ_SECURITY_SYNC_ENABLED is set."
    );
  }

  return {
    repos,
    intervalMs: environmentInteger(environment, "FORGEIQ_SECURITY_SYNC_INTERVAL_MS", 3_600_000, 60_000, 86_400_000),
    providers: providers ?? [...ALERT_PROVIDERS],
    ...(gateRaw ? { gateSeverity: gateRaw as ReviewSeverity } : {}),
    ...(tokenEnv ? { tokenEnv } : {}),
    ...(installationId !== undefined ? { installationId } : {})
  };
}

export interface WorkerSecuritySyncDeps {
  config: WorkerSecuritySyncConfig;
  appId: string;
  privateKey: string;
  pool: Pool;
  workerId: string;
}

export interface WorkerSecuritySyncSummary {
  repositories: number;
  synced: number;
  failed: number;
  /** Repositories whose severity gate reported violations. */
  gateViolations: string[];
}

/**
 * OPS-001 — runs one security-alert sync across all configured repositories
 * and returns a machine-readable summary. Failures on one repo are logged
 * and counted, never fatal to the sweep.
 */
export async function runWorkerSecuritySyncSweep(
  deps: WorkerSecuritySyncDeps
): Promise<WorkerSecuritySyncSummary> {
  const { config } = deps;
  let token: string;
  if (config.tokenEnv) {
    const value = process.env[config.tokenEnv]?.trim();
    if (!value) {
      throw new Error(`Environment variable ${config.tokenEnv} (FORGEIQ_SECURITY_SYNC_TOKEN_ENV) is not set.`);
    }
    token = value;
  } else {
    const installation = await createGitHubInstallationToken({
      appId: deps.appId,
      privateKey: deps.privateKey,
      installationId: config.installationId!
    });
    token = installation.token;
  }

  const store = new PostgresSecurityFindingsStore(deps.pool);
  const summary: WorkerSecuritySyncSummary = {
    repositories: config.repos.length,
    synced: 0,
    failed: 0,
    gateViolations: []
  };

  for (const repo of config.repos) {
    const [owner, name] = repo.split("/") as [string, string];
    try {
      const report = await syncRepositorySecurityAlerts({
        owner,
        repository: name,
        token,
        providers: config.providers,
        store,
        ...(config.gateSeverity ? { gate: config.gateSeverity } : {})
      });
      summary.synced += 1;
      if (report.gate && !report.gate.passed) {
        summary.gateViolations.push(repo);
      }
      console.log(JSON.stringify({
        event: "security_sync_complete",
        workerId: deps.workerId,
        repository: repo,
        providers: report.providers.map((p) => p.provider),
        findings: report.summary.total,
        stale: report.stale.length,
        gate: report.gate ? { passed: report.gate.passed, openViolations: report.gate.openViolations } : null
      }));
    } catch (error) {
      summary.failed += 1;
      console.error(JSON.stringify({
        event: "security_sync_error",
        workerId: deps.workerId,
        repository: repo,
        error: error instanceof Error ? error.message : String(error)
      }));
    }
  }
  return summary;
}
