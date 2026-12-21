import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  collectNpmDependencyInventory,
  type SecurityFinding,
  type SecurityFindingsStore
} from "@forgeiq/security";
import type { RemediationAuditLog } from "./audit.js";
import type { RemediationJobStore } from "./job-store.js";
import type { PatchGenerator } from "./patcher.js";
import { runRemediationPipeline, type RemediationPipelineResult, type RunRemediationOptions } from "./pipeline.js";
import { buildRemediationBatchReport, type RemediationBatchReport } from "./report.js";
import { LOCKFILE_PATHS, type RemediationAction } from "./types.js";

const REMEDIATABLE_CODE_CATEGORIES = new Set(["code-security", "code-quality"]);
const DEFAULT_MAX_SOURCE_CHARS = 256 * 1024;

/**
 * Loads the file set a remediation pipeline may read: npm manifests, root
 * lockfiles, and (for code findings) the source files they reference.
 */
export async function loadRemediationWorkspaceFiles(
  checkoutDir: string,
  findings: SecurityFinding[],
  options: { maxSourceChars?: number } = {}
): Promise<Record<string, string>> {
  const maxSourceChars = options.maxSourceChars ?? DEFAULT_MAX_SOURCE_CHARS;
  const inventory = await collectNpmDependencyInventory(checkoutDir);
  const manifestPaths = [...new Set(inventory.flatMap((m) => m.dependencies.map((d) => d.manifestPath)))];
  const files: Record<string, string> = {};
  for (const manifestPath of manifestPaths) {
    files[manifestPath] = await readFile(path.join(checkoutDir, manifestPath), "utf8");
  }
  for (const lockfile of LOCKFILE_PATHS) {
    if (lockfile in files) continue;
    try {
      files[lockfile] = await readFile(path.join(checkoutDir, lockfile), "utf8");
    } catch {
      // No lockfile at repo root — nothing to regenerate.
    }
  }
  for (const finding of findings) {
    const target = finding.location?.path;
    if (!target || target in files || finding.category === "dependency") continue;
    try {
      const content = await readFile(path.join(checkoutDir, target), "utf8");
      if (content.length <= maxSourceChars) files[target] = content;
    } catch {
      // Missing/unreadable source — the pipeline will fail this finding cleanly.
    }
  }
  return files;
}

export interface RemediationSweepOptions {
  /** Repository identifier in "owner/name" form. */
  repository: string;
  /** Local checkout the patch generator reads files from. */
  checkoutDir: string;
  findingsStore: SecurityFindingsStore;
  jobStore: RemediationJobStore;
  /** Restrict the sweep to a single finding fingerprint. */
  findingFingerprint?: string;
  /**
   * Admit code-security/code-quality findings. Requires the pipeline policy
   * to permit code patches and a `code-patch` generator to be configured.
   */
  includeCodeFindings?: boolean;
  /**
   * Pipeline options applied to every finding (policy, generators, execution,
   * lockfile, headCommitSha, ...). `repository` and `files` are supplied by
   * the sweep itself.
   */
  pipeline?: Omit<RunRemediationOptions, "repository" | "files" | "headCommitSha"> & {
    headCommitSha?: string | null;
  };
  /** Actor recorded on finding status transitions. */
  actor?: string;
  /** Optional append-only audit log for sweep outcomes (OPS-002). */
  audit?: RemediationAuditLog;
  /**
   * Maximum pipeline attempts per finding before dead-lettering (OPS-003).
   * Findings whose job has already failed this many times are skipped.
   */
  maxAttempts?: number;
  /**
   * Maximum findings processed per sweep (OPS-005 cost bound). Candidates
   * beyond the cap are deferred to the next sweep.
   */
  maxFindings?: number;
}

export interface RemediationSweepResult {
  /** Number of candidate findings considered (before idempotent skips). */
  candidates: number;
  /** Findings skipped because a validated/approved/published job exists. */
  skipped: number;
  /** Findings dead-lettered after exhausting maxAttempts (OPS-003). */
  deadLettered: number;
  /** Candidates deferred because maxFindings was reached (OPS-005). */
  deferred: number;
  results: RemediationPipelineResult[];
  report: RemediationBatchReport;
}

/**
 * Runs the remediation pipeline over a repository's open findings — the
 * shared implementation behind `forgeiq security-remediate` and the
 * remediation worker. Idempotent: findings with validated/approved/published
 * jobs are skipped unless `findingFingerprint` targets them explicitly.
 */
export async function runRemediationSweep(
  options: RemediationSweepOptions
): Promise<RemediationSweepResult> {
  const includeCode = options.includeCodeFindings === true;
  const stored = await options.findingsStore.listByRepository(options.repository);
  const candidates = stored.filter((finding) =>
    (finding.status === "open" || finding.status === "triaged")
    && (finding.category === "dependency"
      || (includeCode && REMEDIATABLE_CODE_CATEGORIES.has(finding.category)))
    && (finding.category === "dependency" ? typeof finding.evidence.fixedVersion === "string" : true)
    && (!options.findingFingerprint || finding.fingerprint === options.findingFingerprint)
  );
  if (options.findingFingerprint && candidates.length === 0) {
    throw new Error(`Finding '${options.findingFingerprint}' was not found or is not remediable.`);
  }
  if (candidates.length === 0) {
    return {
      candidates: 0,
      deferred: 0,
      skipped: 0,
      deadLettered: 0,
      results: [],
      report: buildRemediationBatchReport(options.repository, [])
    };
  }

  const maxFindings = options.maxFindings;
  const bounded = maxFindings !== undefined && candidates.length > maxFindings
    ? candidates.slice(0, maxFindings)
    : candidates;
  const deferred = candidates.length - bounded.length;

  const files = await loadRemediationWorkspaceFiles(options.checkoutDir, bounded);
  const results: RemediationPipelineResult[] = [];
  let skipped = 0;
  let deadLettered = 0;
  const actor = options.actor ?? "forgeiq-remediate";
  const maxAttempts = options.maxAttempts ?? 3;

  for (const finding of bounded) {
    const existing = await options.jobStore.findByFinding(finding.fingerprint);
    if (!options.findingFingerprint && existing && ["validated", "approved", "published", "escalated", "rejected"].includes(existing.state)) {
      skipped += 1;
      continue;
    }
    // OPS-003 dead-letter: a job that has already failed maxAttempts times is
    // not retried automatically; it requires human intervention.
    const priorFailures = existing?.history.filter((t) => t.to === "failed").length ?? 0;
    if (!options.findingFingerprint && existing?.state === "failed" && priorFailures >= maxAttempts) {
      deadLettered += 1;
      await options.audit?.record({
        repository: options.repository,
        jobId: existing.id,
        findingFingerprint: finding.fingerprint,
        action: "sweep.dead-letter",
        actor,
        detail: { failures: priorFailures, maxAttempts }
      });
      continue;
    }
    const result = await runRemediationPipeline(finding, {
      ...(options.pipeline ?? {}),
      headCommitSha: options.pipeline?.headCommitSha ?? null,
      repository: options.repository,
      files,
      validation: { baseFiles: files }
    });
    // Preserve attempt history across sweeps: the pipeline creates a fresh
    // job, so graft the prior job's history on with an explicit retry seam.
    if (existing && existing.id === result.job.id) {
      result.job = {
        ...result.job,
        history: [
          ...existing.history,
          {
            from: existing.state,
            to: "planned" as const,
            at: new Date().toISOString(),
            actor,
            note: "remediation retry"
          },
          ...result.job.history
        ],
        createdAt: existing.createdAt
      };
    }
    await options.jobStore.save(result.job);
    if (result.outcome === "validated") {
      await options.findingsStore.updateStatus(finding.fingerprint, "fix-validated", { actor });
    }
    await options.audit?.record({
      repository: options.repository,
      jobId: result.job.id,
      findingFingerprint: finding.fingerprint,
      action: `sweep.${result.outcome}`,
      actor,
      detail: {
        state: result.job.state,
        action: result.job.plan?.action ?? null,
        patchFiles: result.job.patch?.files.map((f) => f.path) ?? [],
        attempt: priorFailures + 1
      }
    });
    results.push(result);
  }

  return {
    candidates: bounded.length,
    deferred,
    skipped,
    deadLettered,
    results,
    report: buildRemediationBatchReport(options.repository, results)
  };
}

export type { PatchGenerator, RemediationAction };
