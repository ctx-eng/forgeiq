import type {
  FindingCategory,
  RemediationAction,
  RemediationState,
  SecurityFindingCategory,
  Severity,
  SpecialistId,
} from "@/lib/forgeiq-api/types";

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Info",
};

export const SECURITY_CATEGORY_LABELS: Record<SecurityFindingCategory, string> = {
  malware: "Malware",
  dependency: "Dependency",
  "code-security": "Code security",
  secret: "Secret",
  "code-quality": "Code quality",
};

export const REVIEW_CATEGORY_LABELS: Record<FindingCategory, string> = {
  security: "Security",
  correctness: "Correctness",
  reliability: "Reliability",
  performance: "Performance",
  testing: "Testing",
  maintainability: "Maintainability",
};

export const SPECIALIST_LABELS: Record<SpecialistId, string> = {
  security: "Security",
  correctness: "Correctness",
  reliability: "Reliability",
  performance: "Performance",
  testing: "Testing",
};

export const REMEDIATION_ACTION_LABELS: Record<RemediationAction, string> = {
  "dependency-bump": "Dependency bump",
  "code-patch": "Code patch",
  "remove-dependency": "Remove dependency",
  escalate: "Escalate to human",
  none: "No automatic action",
};

export const REMEDIATION_STATE_LABELS: Record<RemediationState, string> = {
  planned: "Planned",
  "patch-generated": "Patch generated",
  validating: "Validating",
  validated: "Validated",
  approved: "Approved",
  published: "Published",
  failed: "Failed",
  rejected: "Rejected",
  escalated: "Escalated",
};

export const SEVERITY_RANK: Record<string, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};
