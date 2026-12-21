import type { SecurityFinding } from "@forgeiq/security";
import { evaluateRemediationPolicy, type RemediationPolicy } from "./policy.js";
import type { RemediationPlan } from "./types.js";

export interface PlanRemediationOptions {
  policy?: RemediationPolicy;
  /** Repo-relative paths the planner believes are relevant (manifest paths, etc.). */
  candidatePaths?: string[];
}

/**
 * Maps a normalized SecurityFinding to a remediation plan.
 *
 * Deterministic and side-effect free: it never generates patch content —
 * that is the patch generator's job. Plans for escalated findings carry
 * action "escalate" and an empty target path list.
 */
export function planRemediation(
  finding: SecurityFinding,
  options: PlanRemediationOptions = {}
): RemediationPlan {
  const decision = evaluateRemediationPolicy(finding.category, options.policy);
  const targetPaths = decision.permitted
    ? (options.candidatePaths ?? (finding.location ? [finding.location.path] : []))
    : [];
  return {
    findingFingerprint: finding.fingerprint,
    action: decision.action,
    rationale: decision.reason,
    targetPaths,
    requiresApproval: decision.requiresApproval
  };
}
