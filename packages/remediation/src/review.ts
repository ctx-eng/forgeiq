import type { GeneratedPatch, RemediationJob, ReviewReport } from "./types.js";

export interface IndependentReviewContext {
  now?: Date;
}

/**
 * Independent review pass — a separate deterministic verification of the
 * generated patch against the original finding and job state. This is the
 * "validate independently" step: it does not trust the patch generator's
 * own claims and re-checks linkage, scope and evidence.
 */
export function reviewRemediationPatch(
  job: RemediationJob,
  patch: GeneratedPatch,
  context: IndependentReviewContext = {}
): ReviewReport {
  const findings: string[] = [];
  const now = (context.now ?? new Date()).toISOString();

  if (!job.plan) findings.push("job has no remediation plan");
  if (job.plan && patch.plan.findingFingerprint !== job.findingFingerprint) {
    findings.push("patch plan fingerprint does not match the job's finding");
  }
  if (patch.plan.findingFingerprint !== job.findingFingerprint) {
    findings.push("patch was generated for a different finding fingerprint");
  }
  if (patch.files.length === 0) findings.push("patch contains no file changes");
  if (job.state !== "validating") {
    findings.push(`review invoked in unexpected state '${job.state}'`);
  }
  if (job.validation && !job.validation.passed) {
    findings.push("deterministic validation did not pass");
  }

  return {
    passed: findings.length === 0,
    findings,
    ranAt: now
  };
}
