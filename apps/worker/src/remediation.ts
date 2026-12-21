import type { Pool } from "pg";
import type { ReviewModelProvider } from "@forgeiq/reviewer";
import { PostgresSecurityFindingsStore } from "@forgeiq/security";
import {
  createAiPatchGenerator,
  DEFAULT_REMEDIATION_POLICY,
  DockerSandboxExecutor,
  dockerAvailable,
  PostgresRemediationAuditLog,
  PostgresRemediationJobStore,
  runRemediationSweep,
  type RemediationExecutionCheck,
  type RemediationLockfileRegeneration,
  type RunRemediationOptions
} from "@forgeiq/remediation";
import { environmentInteger } from "./config.js";

export interface WorkerRemediationRepo {
  /** Repository identifier in "owner/name" form. */
  repository: string;
  /** Local checkout the sweep reads files from. */
  checkoutDir: string;
}

export interface WorkerRemediationConfig {
  repos: WorkerRemediationRepo[];
  intervalMs: number;
  allowCodePatch: boolean;
  validateCommand?: string;
  sandboxImage?: string;
  regenLockfile?: string;
  maxAttempts: number;
  /** Max findings processed per repository per sweep (OPS-005). */
  maxFindingsPerSweep: number;
  /** Max container executions per sweep across all repos (OPS-005). */
  maxSandboxRuns: number;
}

/**
 * Parses `FORGEIQ_REMEDIATION_REPOS` entries of the form
 * `owner/name=/absolute/checkout`, comma-separated.
 */
export function parseRemediationRepos(raw: string): WorkerRemediationRepo[] {
  const repos = raw.split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const eq = entry.indexOf("=");
    if (eq <= 0) throw new Error(`Invalid FORGEIQ_REMEDIATION_REPOS entry '${entry}'; expected owner/name=/path/to/checkout.`);
    const repository = entry.slice(0, eq).trim();
    const checkoutDir = entry.slice(eq + 1).trim();
    if (!/^[^/\s]+\/[^/\s]+$/.test(repository)) {
      throw new Error(`Invalid repository '${repository}' in FORGEIQ_REMEDIATION_REPOS; expected owner/name.`);
    }
    if (!checkoutDir.startsWith("/")) {
      throw new Error(`Checkout dir for '${repository}' must be an absolute path.`);
    }
    return { repository, checkoutDir };
  });
  if (repos.length === 0) throw new Error("FORGEIQ_REMEDIATION_REPOS must list at least one owner/name=/path entry.");
  return repos;
}

/** Returns undefined when remediation sweeps are disabled (default). */
export function loadWorkerRemediationConfig(
  environment: NodeJS.ProcessEnv = process.env
): WorkerRemediationConfig | undefined {
  const enabled = environment.FORGEIQ_REMEDIATION_ENABLED?.trim().toLowerCase();
  if (!enabled || enabled === "false" || enabled === "0") return undefined;
  if (enabled !== "true" && enabled !== "1" && enabled !== "yes") {
    throw new Error("FORGEIQ_REMEDIATION_ENABLED must be true, false, 1, 0, or yes.");
  }
  const reposRaw = environment.FORGEIQ_REMEDIATION_REPOS?.trim();
  if (!reposRaw) throw new Error("FORGEIQ_REMEDIATION_REPOS is required when FORGEIQ_REMEDIATION_ENABLED is set.");
  const validateCommand = environment.FORGEIQ_REMEDIATION_VALIDATE_COMMAND?.trim() || undefined;
  const regenLockfile = environment.FORGEIQ_REMEDIATION_REGEN_LOCKFILE?.trim() || undefined;
  const sandboxImage = environment.FORGEIQ_REMEDIATION_SANDBOX_IMAGE?.trim() || undefined;
  return {
    repos: parseRemediationRepos(reposRaw),
    intervalMs: environmentInteger(environment, "FORGEIQ_REMEDIATION_INTERVAL_MS", 300_000, 5_000, 3_600_000),
    allowCodePatch: ["true", "1", "yes"].includes(
      environment.FORGEIQ_REMEDIATION_ALLOW_CODE_PATCH?.trim().toLowerCase() ?? ""
    ),
    ...(validateCommand ? { validateCommand } : {}),
    ...(sandboxImage ? { sandboxImage } : {}),
    ...(regenLockfile ? { regenLockfile } : {}),
    maxAttempts: environmentInteger(environment, "FORGEIQ_REMEDIATION_MAX_ATTEMPTS", 3, 1, 100),
    maxFindingsPerSweep: environmentInteger(environment, "FORGEIQ_REMEDIATION_MAX_FINDINGS_PER_SWEEP", 50, 1, 10_000),
    maxSandboxRuns: environmentInteger(environment, "FORGEIQ_REMEDIATION_MAX_SANDBOX_RUNS", 100, 1, 10_000)
  };
}

export interface WorkerRemediationSweepDeps {
  config: WorkerRemediationConfig;
  pool: Pool;
  /** Model provider for AI code patches; required when allowCodePatch is set. */
  reviewProvider?: ReviewModelProvider;
  workerId: string;
}

export interface WorkerRemediationSweepSummary {
  repositories: number;
  candidates: number;
  validated: number;
  escalated: number;
  failed: number;
  deadLettered: number;
  deferred: number;
  skippedRepositories: string[];
}

/**
 * Runs one remediation sweep across all configured repositories. Findings
 * and jobs are persisted through the shared Postgres stores, so sweeps are
 * idempotent across worker restarts and replicas.
 */
export async function runWorkerRemediationSweep(
  deps: WorkerRemediationSweepDeps
): Promise<WorkerRemediationSweepSummary> {
  const { config, pool } = deps;
  const findingsStore = new PostgresSecurityFindingsStore(pool);
  const jobStore = new PostgresRemediationJobStore(pool);
  const audit = new PostgresRemediationAuditLog(pool);

  const includeCode = config.allowCodePatch;
  if (includeCode && !deps.reviewProvider) {
    throw new Error("FORGEIQ_REMEDIATION_ALLOW_CODE_PATCH requires AI review to be enabled (FORGEIQ_WORKER_AI_REVIEW) so a model provider is available.");
  }

  let execution: RemediationExecutionCheck | undefined;
  let lockfile: RemediationLockfileRegeneration | undefined;
  const needsSandbox = Boolean(config.validateCommand || config.regenLockfile);
  if (needsSandbox && !(await dockerAvailable())) {
    throw new Error("Remediation sandbox commands require a working Docker daemon on the worker host.");
  }
  // One executor per sweep enforces the sandbox run budget across repos.
  const sandbox = new DockerSandboxExecutor({ maxExecutions: config.maxSandboxRuns });
  if (config.validateCommand) {
    execution = {
      executor: sandbox,
      command: ["/bin/sh", "-c", config.validateCommand],
      ...(config.sandboxImage ? { image: config.sandboxImage } : {})
    };
  }
  if (config.regenLockfile) {
    lockfile = {
      executor: sandbox,
      command: ["/bin/sh", "-c", config.regenLockfile],
      network: "bridge",
      timeoutMs: 300_000,
      ...(config.sandboxImage ? { image: config.sandboxImage } : {})
    };
  }

  const pipeline: Omit<RunRemediationOptions, "repository" | "files"> = {
    headCommitSha: null,
    ...(includeCode
      ? {
          policy: {
            ...DEFAULT_REMEDIATION_POLICY,
            allowCodePatch: true,
            allowedPathPatterns: [...DEFAULT_REMEDIATION_POLICY.allowedPathPatterns, "**"]
          },
          generators: { "code-patch": createAiPatchGenerator({ provider: deps.reviewProvider! }) }
        }
      : {}),
    ...(execution ? { execution } : {}),
    ...(lockfile ? { lockfile } : {})
  };

  const summary: WorkerRemediationSweepSummary = {
    repositories: config.repos.length,
    candidates: 0,
    validated: 0,
    escalated: 0,
    failed: 0,
    deadLettered: 0,
    deferred: 0,
    skippedRepositories: []
  };

  for (const repo of config.repos) {
    try {
      const sweep = await runRemediationSweep({
        repository: repo.repository,
        checkoutDir: repo.checkoutDir,
        findingsStore,
        jobStore,
        includeCodeFindings: includeCode,
        pipeline,
        actor: `forgeiq-worker:${deps.workerId}`,
        audit,
        maxAttempts: config.maxAttempts,
        maxFindings: config.maxFindingsPerSweep
      });
      summary.candidates += sweep.candidates;
      summary.deferred += sweep.deferred;
      summary.validated += sweep.report.summary.validated;
      summary.escalated += sweep.report.summary.escalated;
      summary.failed += sweep.report.summary.failed;
      summary.deadLettered += sweep.deadLettered;
    } catch (error) {
      // A broken checkout or store error for one repo must not stop the rest.
      summary.skippedRepositories.push(repo.repository);
      console.error(JSON.stringify({
        event: "remediation_sweep_repository_error",
        workerId: deps.workerId,
        repository: repo.repository,
        error: error instanceof Error ? error.message : String(error)
      }));
    }
  }
  return summary;
}
