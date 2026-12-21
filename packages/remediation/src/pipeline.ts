import type { SecurityFinding } from "@forgeiq/security";
import { planRemediation, type PlanRemediationOptions } from "./planner.js";
import { deterministicDependencyBumpGenerator, type PatchGenerator } from "./patcher.js";
import type { RemediationPolicy } from "./policy.js";
import { reviewRemediationPatch } from "./review.js";
import { createRemediationJob, transition } from "./state-machine.js";
import { validatePatch, type PatchValidationContext } from "./validator.js";
import { LOCKFILE_PATHS, type GeneratedPatch, type RemediationAction, type RemediationJob } from "./types.js";
import type { SandboxExecutor } from "./sandbox.js";

export interface RemediationExecutionCheck {
  /** Sandbox executor (e.g. DockerSandboxExecutor). */
  executor: SandboxExecutor;
  /** Command argv run inside the sandbox against the patched workspace. */
  command: string[];
  /** Container image override. */
  image?: string;
  /** Wall-clock timeout in ms. */
  timeoutMs?: number;
  /** Working directory inside the sandbox. */
  workdir?: string;
}

export { LOCKFILE_PATHS } from "./types.js";

export interface RemediationLockfileRegeneration {
  executor: SandboxExecutor;
  /**
   * Fixed command argv run inside the sandbox (e.g.
   * `["npm","install","--package-lock-only","--ignore-scripts"]`). Must not
   * execute repository-controlled code paths.
   */
  command: string[];
  image?: string;
  timeoutMs?: number;
  workdir?: string;
  /** "bridge" permits registry egress; keep "none" unless required. */
  network?: "none" | "bridge";
}

export interface RunRemediationOptions extends PlanRemediationOptions {
  repository: string;
  headCommitSha: string | null;
  /** Files the patch generator may read (repo-relative path → content). */
  files: Record<string, string>;
  /** Validation context (base files for scope checks, policy overrides). */
  validation?: PatchValidationContext;
  /** Patch generator; defaults to the deterministic dependency-bump generator. */
  generator?: PatchGenerator;
  /** Per-action generator overrides (e.g. AI generator for code-patch). */
  generators?: Partial<Record<RemediationAction, PatchGenerator>>;
  /** Optional isolated-execution check (AI-004) run after static validation. */
  execution?: RemediationExecutionCheck;
  /** Optional lockfile regeneration run after patch generation, before validation. */
  lockfile?: RemediationLockfileRegeneration;
  jobId?: string;
  now?: Date;
}

export interface RemediationPipelineResult {
  job: RemediationJob;
  outcome: "validated" | "escalated" | "failed";
}

/**
 * Runs a finding through the remediation pipeline up to (but not including)
 * publication:
 *
 *   planned → patch-generated → validating → validated
 *
 * Escalated or failed jobs terminate early. A "validated" job still requires
 * explicit approval before any branch/PR is created — this pipeline never
 * publishes and never merges.
 */
export async function runRemediationPipeline(
  finding: SecurityFinding,
  options: RunRemediationOptions
): Promise<RemediationPipelineResult> {
  const now = options.now ?? new Date();
  let job = createRemediationJob({
    id: options.jobId ?? `remediation:${finding.fingerprint.slice(0, 16)}`,
    repository: options.repository,
    findingFingerprint: finding.fingerprint,
    now
  });

  const plan = planRemediation(finding, {
    ...(options.policy ? { policy: options.policy } : {}),
    ...(options.candidatePaths ? { candidatePaths: options.candidatePaths } : {})
  });
  job = { ...job, plan };

  if (plan.action === "escalate" || plan.action === "none") {
    job = transition(job, "escalated", { actor: "planner", note: plan.rationale, now });
    return { job, outcome: "escalated" };
  }

  const generator = options.generators?.[plan.action]
    ?? options.generator
    ?? deterministicDependencyBumpGenerator;
  let patch: GeneratedPatch;
  try {
    patch = await generator.generate({
      plan,
      finding,
      files: options.files,
      baseCommitSha: options.headCommitSha
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    job = transition(job, "failed", { actor: "patch-generator", note: message, now });
    return { job, outcome: "failed" };
  }

  job = { ...job, patch };
  job = transition(job, "patch-generated", { actor: generator.name, now });

  if (options.lockfile && patch.plan.action === "dependency-bump") {
    const regen = options.lockfile;
    const patchedFiles: Record<string, string> = { ...options.files };
    for (const file of patch.files) patchedFiles[file.path] = file.content;
    const collectPaths = LOCKFILE_PATHS.filter((p) => p in patchedFiles);
    if (collectPaths.length > 0) {
      const result = await regen.executor.execute({
        files: patchedFiles,
        command: regen.command,
        collectPaths: [...collectPaths],
        ...(regen.image ? { image: regen.image } : {}),
        ...(regen.timeoutMs ? { timeoutMs: regen.timeoutMs } : {}),
        ...(regen.workdir ? { workdir: regen.workdir } : {}),
        ...(regen.network ? { network: regen.network } : {})
      });
      const ok = result.exitCode === 0 && !result.timedOut;
      if (!ok) {
        const detail = result.timedOut
          ? `lockfile regeneration timed out after ${result.durationMs}ms`
          : `lockfile regeneration exited ${result.exitCode ?? "unknown"}`;
        job = transition(job, "failed", { actor: "lockfile-regeneration", note: detail, now });
        return { job, outcome: "failed" };
      }
      // Merge regenerated lockfiles back into the patch.
      const merged = [...patch.files];
      for (const [lockPath, content] of Object.entries(result.files ?? {})) {
        const existing = merged.findIndex((f) => f.path === lockPath);
        const entry = { path: lockPath, content };
        if (existing >= 0) merged[existing] = entry;
        else merged.push(entry);
      }
      patch = { ...patch, files: merged };
      job = { ...job, patch };
    }
  }

  job = transition(job, "validating", { actor: "validator", now });

  const validation = validatePatch(patch, {
    ...(options.validation ?? {}),
    ...(options.policy ? { policy: options.policy } : {}),
    now
  });
  job = { ...job, validation };
  if (!validation.passed) {
    job = transition(job, "failed", { actor: "validator", note: "deterministic validation failed", now });
    return { job, outcome: "failed" };
  }

  if (options.execution) {
    const exec = options.execution;
    const patchedFiles: Record<string, string> = { ...options.files };
    for (const file of patch.files) patchedFiles[file.path] = file.content;
    const result = await exec.executor.execute({
      files: patchedFiles,
      command: exec.command,
      ...(exec.image ? { image: exec.image } : {}),
      ...(exec.timeoutMs ? { timeoutMs: exec.timeoutMs } : {}),
      ...(exec.workdir ? { workdir: exec.workdir } : {})
    });
    const passed = result.exitCode === 0 && !result.timedOut;
    const detail = result.timedOut
      ? `execution timed out after ${result.durationMs}ms`
      : `exit code ${result.exitCode ?? "unknown"} in ${result.durationMs}ms`;
    validation.checks.push({
      name: `sandbox-execution:${exec.executor.name}`,
      passed,
      detail
    });
    validation.passed = validation.passed && passed;
    job = { ...job, validation };
    if (!passed) {
      job = transition(job, "failed", { actor: "sandbox-executor", note: detail, now });
      return { job, outcome: "failed" };
    }
  }

  const review = reviewRemediationPatch(job, patch, { now });
  job = { ...job, review };
  if (!review.passed) {
    job = transition(job, "failed", { actor: "independent-review", note: review.findings.join("; "), now });
    return { job, outcome: "failed" };
  }

  job = transition(job, "validated", { actor: "pipeline", note: "patch validated and independently reviewed", now });
  return { job, outcome: "validated" };
}
