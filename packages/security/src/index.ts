export type {
  SecurityAlertProvider,
  SecurityFinding,
  SecurityFindingCategory,
  SecurityFindingEvidence,
  SecurityFindingLocation,
  SecurityFindingSource,
  SecurityFindingStatus,
  SecurityProviderSyncResult,
  SecuritySyncReport,
  StaleSecurityFinding
} from "./types.js";

export { computeSecurityFindingFingerprint } from "./fingerprint.js";
export type { FindingFingerprintInput } from "./fingerprint.js";

export {
  fetchGitHubCodeScanningAlerts,
  fetchGitHubDependabotAlerts,
  mapCodeScanningAlert,
  mapDependabotAlert,
  SecurityAlertApiError
} from "./github-alerts.js";
export type {
  FetchGitHubSecurityAlertsOptions,
  GitHubAlertFetch
} from "./github-alerts.js";

export {
  InMemorySecurityFindingsStore,
  JsonlSecurityFindingsStore,
  PostgresSecurityFindingsStore
} from "./store.js";
export type { PgPoolLike, SecurityFindingsStore } from "./store.js";

export { syncRepositorySecurityAlerts } from "./sync.js";
export type { SyncRepositorySecurityAlertsOptions } from "./sync.js";

export { renderSecuritySyncMarkdown } from "./report.js";
