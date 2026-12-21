import type { SecurityFinding } from "@forgeiq/security";
import { planRemediation, type PlanRemediationOptions } from "./planner.js";
import { deterministicDependencyBumpGenerator, type PatchGenerator } from "./patcher.js";
import type { RemediationPolicy } from "./policy.js";
import { reviewRemediationPatch } from "./review.js";
import { createRemediationJob, transition } from "./state-machine.js";
import { validatePatch, type PatchValidationContext } from "./validator.js";
import type { GeneratedPatch, RemediationAction, RemediationJob } from "./types.js";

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

  const review = reviewRemediationPatch(job, patch, { now });
  job = { ...job, review };
  if (!review.passed) {
    job = transition(job, "failed", { actor: "independent-review", note: review.findings.join("; "), now });
    return { job, outcome: "failed" };
  }

  job = transition(job, "validated", { actor: "pipeline", note: "patch validated and independently reviewed", now });
  return { job, outcome: "validated" };
}
