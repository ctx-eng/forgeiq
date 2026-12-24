export type {
  SecurityAlertProvider,
  SecurityFinding,
  SecurityFindingCategory,
  SecurityFindingEvidence,
  SecurityFindingLocation,
  SecurityFindingSource,
  SecurityFindingStatus,
  SecurityFindingsSummary,
  SecurityGateResult,
  SecurityProviderSyncResult,
  SecuritySyncReport,
  SecuritySyncTrend,
  StaleSecurityFinding
} from "./types.js";

export { computeSecurityFindingFingerprint } from "./fingerprint.js";
export type { FindingFingerprintInput } from "./fingerprint.js";

export {
  fetchGitHubCodeScanningAlerts,
  fetchGitHubDependabotAlerts,
  fetchGitHubSecretScanningAlerts,
  mapCodeScanningAlert,
  mapDependabotAlert,
  mapSecretScanningAlert,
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

export { parseSarifFindings, readSarifDocument } from "./sarif.js";

export { eslintJsonAdapter, ingestScannerReportFiles } from "./scanners.js";
export type { QualityScannerAdapter } from "./scanners.js";

export {
  ruffJsonAdapter,
  clippyJsonAdapter,
  goVetJsonAdapter,
  semgrepJsonAdapter
} from "./scanners.js";

export { buildCycloneDxSbom } from "./sbom.js";
export type { CycloneDxSbom } from "./sbom.js";

export {
  resolveLockfileVersions,
  findResolvedVersion,
  type LockfileResolution,
  type PackageManager,
  LOCKFILE_PATHS
} from "./lockfile.js";

export {
  BlocklistMalwareProvider,
  OsvMalwareProvider,
  NpmAdvisoryMalwareProvider,
  collectNpmDependencyInventory
} from "./malware.js";
export type {
  DependencyInventoryEntry,
  MalwareBlocklistEntry,
  MalwareIntelligenceProvider,
  MalwareFeedFetch,
  PackageManifestScan
} from "./malware.js";

export { renderSecuritySyncMarkdown } from "./report.js";
