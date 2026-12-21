import type { SecurityFinding } from "@forgeiq/security";

// ---------------------------------------------------------------------------
// Lifecycle states (see PLAN.md remediation state machine)
// ---------------------------------------------------------------------------

export type RemediationState =
  | "planned"
  | "patch-generated"
  | "validating"
  | "validated"
  | "approved"
  | "published"
  | "failed"
  | "rejected"
  | "escalated";

export type RemediationAction =
  | "dependency-bump"
  | "code-patch"
  | "remove-dependency"
  | "escalate"
  | "none";

export interface RemediationPlan {
  findingFingerprint: string;
  action: RemediationAction;
  rationale: string;
  /** Repository-relative paths the patch may touch. */
  targetPaths: string[];
  /** True when policy requires explicit human approval before publication. */
  requiresApproval: boolean;
}

/** A complete new file content proposed by a patch generator. */
export interface PatchFile {
  path: string;
  content: string;
}

export interface GeneratedPatch {
  plan: RemediationPlan;
  files: PatchFile[];
  /** Generator identifier, e.g. "deterministic:dependency-bump" or a model provider name. */
  generator: string;
  /** Commit SHA the patch was generated against; stale patches are rejected. */
  baseCommitSha: string | null;
  /** Structured change descriptor used by validators (e.g. dependencyName/toVersion). */
  metadata?: Record<string, string>;
}

export interface ValidationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface ValidationReport {
  passed: boolean;
  checks: ValidationCheck[];
  ranAt: string;
}

export interface ReviewReport {
  passed: boolean;
  findings: string[];
  ranAt: string;
}

export interface StateTransition {
  from: RemediationState;
  to: RemediationState;
  at: string;
  actor?: string;
  note?: string;
}

export interface RemediationPublication {
  branch: string;
  commitSha: string;
  baseSha: string;
  pullRequestNumber: number;
  pullRequestUrl: string;
  pullRequestHtmlUrl: string;
  publishedAt: string;
  /** Set when the fix PR is observed merged (PR-007 tracking). */
  mergedAt?: string;
}

export interface RemediationJob {
  id: string;
  repository: string;
  findingFingerprint: string;
  state: RemediationState;
  plan?: RemediationPlan;
  patch?: GeneratedPatch;
  validation?: ValidationReport;
  review?: ReviewReport;
  publication?: RemediationPublication;
  history: StateTransition[];
  createdAt: string;
  updatedAt: string;
}

export interface RemediationContext {
  repository: string;
  /** Current head commit SHA; patches are bound to it. */
  headCommitSha: string | null;
}

export { type SecurityFinding };
