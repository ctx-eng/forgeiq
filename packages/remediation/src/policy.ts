import type { SecurityFindingCategory } from "@forgeiq/security";
import type { RemediationAction } from "./types.js";

/**
 * Remediation approval policy — implements the PR-generation policy table:
 * which finding categories may be auto-remediated, which always escalate,
 * and which repository paths a patch may touch.
 */
export interface RemediationPolicy {
  /** Allow automated dependency-version bumps when a fixed version exists. */
  allowDependencyBump: boolean;
  /** Allow AI-generated code patches (requires isolated validation + review). */
  allowCodePatch: boolean;
  /** Categories that always escalate to a human, never auto-remediate. */
  escalateCategories: SecurityFindingCategory[];
  /** Glob-ish path patterns a patch may modify ("**" and "*" supported). */
  allowedPathPatterns: string[];
  /** Hard limits on generated patches. */
  maxPatchFiles: number;
  maxPatchBytes: number;
  /** When true, every validated patch still needs explicit approval. */
  requireApprovalForAll: boolean;
}

export const DEFAULT_REMEDIATION_POLICY: RemediationPolicy = {
  allowDependencyBump: true,
  allowCodePatch: false, // AI code patches stay off until isolated execution lands
  escalateCategories: ["malware", "secret"],
  allowedPathPatterns: [
    "**/package.json",
    "package.json",
    "pnpm-lock.yaml",
    "package-lock.json",
    "npm-shrinkwrap.json",
    "yarn.lock"
  ],
  maxPatchFiles: 10,
  maxPatchBytes: 512_000,
  requireApprovalForAll: true
};

export interface PolicyDecision {
  permitted: boolean;
  action: RemediationAction;
  reason: string;
  requiresApproval: boolean;
}

/** Decides whether a finding category/action is permitted by policy. */
export function evaluateRemediationPolicy(
  category: SecurityFindingCategory,
  policy: RemediationPolicy = DEFAULT_REMEDIATION_POLICY
): PolicyDecision {
  if (policy.escalateCategories.includes(category)) {
    return {
      permitted: false,
      action: "escalate",
      reason: `${category} findings always require human review; ForgeIQ never auto-remediates them.`,
      requiresApproval: true
    };
  }
  if (category === "dependency") {
    if (!policy.allowDependencyBump) {
      return {
        permitted: false,
        action: "escalate",
        reason: "Dependency bumps are disabled by policy.",
        requiresApproval: true
      };
    }
    return {
      permitted: true,
      action: "dependency-bump",
      reason: "Vulnerable dependency with a candidate fix; deterministic manifest update.",
      requiresApproval: policy.requireApprovalForAll
    };
  }
  if (!policy.allowCodePatch) {
    return {
      permitted: false,
      action: "escalate",
      reason: "Code patches require AI generation, which is disabled until isolated validation is configured.",
      requiresApproval: true
    };
  }
  return {
    permitted: true,
    action: "code-patch",
    reason: "Code-level finding eligible for AI patch generation.",
    requiresApproval: policy.requireApprovalForAll
  };
}
