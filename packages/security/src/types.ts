import type { ReviewSeverity } from "@forgeiq/contracts";

export type { ReviewSeverity };

export type SecurityFindingCategory =
  | "malware"
  | "dependency"
  | "code-security"
  | "secret"
  | "code-quality";

export type SecurityFindingStatus =
  | "open"
  | "triaged"
  | "fix-proposed"
  | "fix-validated"
  | "pr-open"
  | "resolved"
  | "dismissed";

export type SecurityAlertProvider = "dependabot" | "code-scanning" | "secret-scanning";

export interface SecurityFindingSource {
  /** Provider identifier, e.g. "github:dependabot" or "github:code-scanning". */
  provider: string;
  /** Provider-native alert identifier (stable across syncs). */
  alertId?: string;
  externalUrl?: string;
}

export interface SecurityFindingLocation {
  path: string;
  startLine?: number;
  endLine?: number;
}

export interface SecurityFindingEvidence {
  ruleId?: string;
  affectedVersion?: string;
  fixedVersion?: string;
  references: string[];
}

export interface SecurityFinding {
  id: string;
  /** Stable deduplication fingerprint; identical across repeated syncs. */
  fingerprint: string;
  /** GitHub repository as "owner/name". */
  repository: string;
  /** Commit the finding was observed at, when the provider reports one. */
  commitSha: string | null;
  category: SecurityFindingCategory;
  source: SecurityFindingSource;
  severity: ReviewSeverity;
  /** 0–1 confidence that the finding is real and actionable. */
  confidence: number;
  title: string;
  description: string;
  location?: SecurityFindingLocation;
  evidence: SecurityFindingEvidence;
  status: SecurityFindingStatus;
  /** Provider-specific original payload, preserved verbatim for audit. */
  payload?: unknown;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string;
}

export interface StaleSecurityFinding {
  fingerprint: string;
  status: SecurityFindingStatus;
  lastSeenAt: string;
}

export interface SecurityProviderSyncResult {
  /** Provider identifier — a SecurityAlertProvider name or a local ingestion label (e.g. "sarif", "malware"). */
  provider: string;
  fetched: number;
  created: number;
  updated: number;
  unchanged: number;
  /** Present when the provider could not be synchronized (e.g. alerts disabled). */
  error?: string;
}

export interface SecurityFindingsSummary {
  total: number;
  byCategory: Record<string, number>;
  bySeverity: Record<string, number>;
  byStatus: Record<string, number>;
  byProvider: Record<string, number>;
}

/** Trend metrics comparing the current sync against the previous sync for the same repository. */
export interface SecuritySyncTrend {
  /** ISO timestamp of the previous sync, if any. */
  previousSyncAt: string | null;
  /** Findings whose fingerprint was not seen in the previous sync. */
  newFindings: number;
  /** Findings that transitioned from open/triaged to resolved/dismissed. */
  resolvedFindings: number;
  /** Findings that transitioned from resolved/dismissed back to open/triaged. */
  reopenedFindings: number;
  /** Findings whose severity changed between syncs. */
  severityChanges: number;
  /** Change in severity counts: previous count minus current count (negative = increase). */
  bySeverityDelta: Record<ReviewSeverity, number>;
  /** Change in status counts: previous count minus current count (negative = increase). */
  byStatusDelta: Record<SecurityFindingStatus, number>;
}

export interface SecurityGateResult {
  /** Minimum severity treated as a gate violation. */
  minSeverity: ReviewSeverity;
  /** Findings at or above threshold that are not resolved/dismissed. */
  openViolations: number;
  /** Fingerprints of violating findings (capped for report size). */
  violatingFingerprints: string[];
  passed: boolean;
}

export interface SecuritySyncReport {
  schemaVersion: "0.1.0";
  generatedAt: string;
  repository: string;
  providers: SecurityProviderSyncResult[];
  /** Findings observed during this sync, with post-merge lifecycle status. */
  findings: SecurityFinding[];
  /** Stored findings for the repository that were not returned by any provider this sync. */
  stale: StaleSecurityFinding[];
  summary: SecurityFindingsSummary;
  /** Present when a severity policy gate was configured. */
  gate?: SecurityGateResult;
  /** Present when trend data could be computed against a previous sync. */
  trend?: SecuritySyncTrend;
}
