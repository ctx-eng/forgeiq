import { readFile } from "node:fs/promises";
import {
  fetchGitHubCodeScanningAlerts,
  fetchGitHubDependabotAlerts,
  fetchGitHubSecretScanningAlerts,
  type FetchGitHubSecurityAlertsOptions,
  type GitHubAlertFetch
} from "./github-alerts.js";
import {
  BlocklistMalwareProvider,
  collectNpmDependencyInventory,
  type MalwareBlocklistEntry,
  type MalwareIntelligenceProvider
} from "./malware.js";
import { ingestScannerReportFiles, type QualityScannerAdapter } from "./scanners.js";
import { parseSarifFindings } from "./sarif.js";
import type { SecurityFindingsStore } from "./store.js";
import type { ReviewSeverity } from "@forgeiq/contracts";
import type {
  SecurityAlertProvider,
  SecurityFinding,
  SecurityFindingStatus,
  SecurityFindingsSummary,
  SecurityGateResult,
  SecurityProviderSyncResult,
  SecuritySyncReport,
  SecuritySyncTrend,
  StaleSecurityFinding
} from "./types.js";

const REMEDIATION_STATUSES: ReadonlySet<SecurityFindingStatus> = new Set([
  "triaged",
  "fix-proposed",
  "fix-validated",
  "pr-open"
]);

const TERMINAL_PROVIDER_STATUSES: ReadonlySet<SecurityFindingStatus> = new Set([
  "resolved",
  "dismissed"
]);

const PROVIDER_SOURCE_NAMES: Record<SecurityAlertProvider, string> = {
  dependabot: "github:dependabot",
  "code-scanning": "github:code-scanning",
  "secret-scanning": "github:secret-scanning"
};

export interface SyncRepositorySecurityAlertsOptions
  extends Omit<FetchGitHubSecurityAlertsOptions, "fetch"> {
  providers?: SecurityAlertProvider[];
  fetch?: GitHubAlertFetch;
  store: SecurityFindingsStore;
  /** Local SARIF 2.1.0 files to ingest alongside GitHub alerts. */
  sarifFiles?: string[];
  /** Optional local dependency malware scan rooted at this directory. */
  malwareScan?: {
    root: string;
    providers?: MalwareIntelligenceProvider[];
    blocklist?: MalwareBlocklistEntry[];
  };
  /** Scanner adapter report files (e.g. ESLint JSON output) to ingest. */
  scannerReports?: Array<{ adapter: QualityScannerAdapter; files: string[] }>;
  /** Optional severity policy gate; open findings at/above it fail the gate. */
  gate?: ReviewSeverity;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`;
}

/** Fields whose change constitutes a meaningful finding update. */
function findingContentKey(finding: SecurityFinding): string {
  return stableStringify({
    category: finding.category,
    status: finding.status,
    severity: finding.severity,
    confidence: finding.confidence,
    title: finding.title,
    description: finding.description,
    location: finding.location ?? null,
    evidence: finding.evidence,
    commitSha: finding.commitSha,
    payload: finding.payload ?? null
  });
}

/**
 * Merges an incoming provider observation with the stored finding.
 *
 * Lifecycle rules:
 * - A provider-reported resolved/dismissed state always wins (the upstream
 *   alert was explicitly closed).
 * - A human "dismissed" status is sticky: local/provider "open" observations
 *   never resurrect it (upstream fixed/dismissed may still transition it).
 * - An open upstream state never downgrades an in-flight remediation status
 *   (triaged / fix-proposed / fix-validated / pr-open).
 * - An open upstream state after a previously resolved finding reopens it,
 *   surfacing regressions instead of hiding them.
 */
function mergeFinding(existing: SecurityFinding | null, incoming: SecurityFinding): SecurityFinding {
  if (!existing) return incoming;
  let status: SecurityFindingStatus;
  if (TERMINAL_PROVIDER_STATUSES.has(incoming.status)) {
    status = incoming.status;
  } else if (existing.status === "dismissed") {
    status = "dismissed";
  } else if (REMEDIATION_STATUSES.has(existing.status)) {
    status = existing.status;
  } else {
    status = incoming.status;
  }
  return {
    ...incoming,
    status,
    createdAt: existing.createdAt,
    id: existing.id
  };
}

async function ingestFindings(
  store: SecurityFindingsStore,
  findings: SecurityFinding[],
  result: SecurityProviderSyncResult,
  seen: Set<string>
): Promise<SecurityFinding[]> {
  result.fetched = findings.length;
  const mergedFindings: SecurityFinding[] = [];
  for (const incoming of findings) {
    const existing = await store.findByFingerprint(incoming.fingerprint);
    const merged = mergeFinding(existing, incoming);
    const changed = !existing || findingContentKey(existing) !== findingContentKey(merged);
    await store.upsert(merged);
    seen.add(merged.fingerprint);
    if (!existing) result.created += 1;
    else if (changed) result.updated += 1;
    else result.unchanged += 1;
    mergedFindings.push(merged);
  }
  return mergedFindings;
}

async function syncGitHubProvider(
  provider: SecurityAlertProvider,
  options: SyncRepositorySecurityAlertsOptions,
  seen: Set<string>
): Promise<{ result: SecurityProviderSyncResult; findings: SecurityFinding[] }> {
  const result: SecurityProviderSyncResult = {
    provider,
    fetched: 0,
    created: 0,
    updated: 0,
    unchanged: 0
  };
  const fetchOptions: FetchGitHubSecurityAlertsOptions = {
    owner: options.owner,
    repository: options.repository,
    token: options.token,
    ...(options.apiBaseUrl !== undefined ? { apiBaseUrl: options.apiBaseUrl } : {}),
    ...(options.fetch !== undefined ? { fetch: options.fetch } : {}),
    ...(options.maxPages !== undefined ? { maxPages: options.maxPages } : {}),
    ...(options.now !== undefined ? { now: options.now } : {})
  };
  const findings = provider === "dependabot"
    ? await fetchGitHubDependabotAlerts(fetchOptions)
    : provider === "secret-scanning"
      ? await fetchGitHubSecretScanningAlerts(fetchOptions)
      : await fetchGitHubCodeScanningAlerts(fetchOptions);
  return { result, findings: await ingestFindings(options.store, findings, result, seen) };
}

async function ingestSarifFiles(
  options: SyncRepositorySecurityAlertsOptions,
  repository: string,
  seen: Set<string>
): Promise<{ result: SecurityProviderSyncResult; findings: SecurityFinding[] }> {
  const result: SecurityProviderSyncResult = {
    provider: "sarif",
    fetched: 0,
    created: 0,
    updated: 0,
    unchanged: 0
  };
  const findings: SecurityFinding[] = [];
  for (const file of options.sarifFiles ?? []) {
    const document: unknown = JSON.parse(await readFile(file, "utf8"));
    findings.push(...parseSarifFindings(document, repository, options.now ? { now: options.now } : {}));
  }
  return { result, findings: await ingestFindings(options.store, findings, result, seen) };
}

async function runMalwareScan(
  options: SyncRepositorySecurityAlertsOptions,
  repository: string,
  seen: Set<string>
): Promise<{ result: SecurityProviderSyncResult; findings: SecurityFinding[] }> {
  const scan = options.malwareScan;
  const result: SecurityProviderSyncResult = {
    provider: "malware",
    fetched: 0,
    created: 0,
    updated: 0,
    unchanged: 0
  };
  if (!scan) return { result, findings: [] };
  const providers: MalwareIntelligenceProvider[] = scan.providers ?? (
    scan.blocklist && scan.blocklist.length > 0
      ? [new BlocklistMalwareProvider(scan.blocklist)]
      : []
  );
  const inventory = await collectNpmDependencyInventory(scan.root);
  const findings: SecurityFinding[] = [];
  for (const provider of providers) {
    findings.push(...await provider.scan(inventory, { repository, ...(options.now ? { now: options.now } : {}) }));
  }
  return { result, findings: await ingestFindings(options.store, findings, result, seen) };
}

/**
 * Synchronizes GitHub security alerts (Dependabot, code scanning, secret
 * scanning) plus optional local SARIF documents and dependency malware scans
 * into the findings store. Idempotent: repeated syncs deduplicate on the
 * stable fingerprint and only report real content changes as updates.
 *
 * Findings absent from a GitHub provider response are reported as `stale` but
 * never auto-dismissed — upstream disappearance alone is not proof of
 * resolution.
 */
export async function syncRepositorySecurityAlerts(
  options: SyncRepositorySecurityAlertsOptions
): Promise<SecuritySyncReport> {
  const providers = options.providers ?? ["dependabot", "code-scanning", "secret-scanning"];
  const hasLocalWork = (options.sarifFiles?.length ?? 0) > 0
    || options.malwareScan !== undefined
    || (options.scannerReports?.length ?? 0) > 0;
  if (providers.length === 0 && !hasLocalWork) {
    throw new Error("At least one security alert provider or local ingestion source is required.");
  }
  if (!options.token.trim() && providers.length > 0) {
    throw new Error("A GitHub access token is required when syncing GitHub alert providers.");
  }
  const owner = options.owner;
  const repositoryName = options.repository;
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repositoryName)) {
    throw new Error("Invalid GitHub owner or repository.");
  }
  const repository = `${owner}/${repositoryName}`;
  const syncStartedAt = (options.now ?? new Date()).toISOString();

  const seen = new Set<string>();
  const mergedFindings: SecurityFinding[] = [];
  const providerResults: SecurityProviderSyncResult[] = [];
  const errors: string[] = [];
  let attempted = 0;
  let failed = 0;

  const runStep = async (
    label: string,
    step: () => Promise<{ result: SecurityProviderSyncResult; findings: SecurityFinding[] }>
  ): Promise<void> => {
    attempted += 1;
    try {
      const synced = await step();
      providerResults.push(synced.result);
      mergedFindings.push(...synced.findings);
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${label}: ${message}`);
      providerResults.push({ provider: label, fetched: 0, created: 0, updated: 0, unchanged: 0, error: message });
    }
  };

  for (const provider of providers) {
    await runStep(provider, () => syncGitHubProvider(provider, options, seen));
  }
  if ((options.sarifFiles?.length ?? 0) > 0) {
    await runStep("sarif", () => ingestSarifFiles(options, repository, seen));
  }
  if (options.malwareScan !== undefined) {
    await runStep("malware", () => runMalwareScan(options, repository, seen));
  }
  for (const report of options.scannerReports ?? []) {
    await runStep(report.adapter.name, async () => {
      const result: SecurityProviderSyncResult = {
        provider: report.adapter.name,
        fetched: 0,
        created: 0,
        updated: 0,
        unchanged: 0
      };
      const findings = await ingestScannerReportFiles(report.adapter, report.files, {
        repository,
        ...(options.now ? { now: options.now } : {})
      });
      return { result, findings: await ingestFindings(options.store, findings, result, seen) };
    });
  }

  if (attempted > 0 && failed === attempted) {
    throw new Error(`All security providers failed to sync: ${errors.join("; ")}`);
  }

  // Capture previous state from the store before ingestion so we can compute
  // trend deltas against the current sync's findings.
  const previousStored = await options.store.listByRepository(repository);
  const previousState = new Map<string, { status: SecurityFindingStatus; severity: ReviewSeverity }>();
  let previousSyncAt: string | null = null;
  for (const finding of previousStored) {
    previousState.set(finding.fingerprint, { status: finding.status, severity: finding.severity });
    if (previousSyncAt === null || finding.updatedAt > previousSyncAt) {
      previousSyncAt = finding.updatedAt;
    }
  }

  const syncedSourceNames = new Set(providers.map((provider) => PROVIDER_SOURCE_NAMES[provider]));
  const stale: StaleSecurityFinding[] = previousStored
    .filter((finding) => syncedSourceNames.has(finding.source.provider) && !seen.has(finding.fingerprint))
    .map((finding) => ({
      fingerprint: finding.fingerprint,
      status: finding.status,
      lastSeenAt: finding.lastSeenAt
    }));

  const summary = summarizeFindings(mergedFindings);
  const gate = options.gate !== undefined ? evaluateGate(mergedFindings, options.gate) : undefined;
  const trend = computeTrend(previousState, previousSyncAt, mergedFindings);

  return {
    schemaVersion: "0.1.0",
    generatedAt: syncStartedAt,
    repository,
    providers: providerResults,
    findings: mergedFindings,
    stale,
    summary,
    ...(gate ? { gate } : {}),
    ...(trend ? { trend } : {})
  };
}

const OPEN_OR_TRIAGED: ReadonlySet<SecurityFindingStatus> = new Set(["open", "triaged"]);
const RESOLVED_OR_DISMISSED: ReadonlySet<SecurityFindingStatus> = new Set(["resolved", "dismissed"]);

/**
 * Computes trend metrics comparing the previous sync's findings against the
 * current sync's findings. Returns null when there is no previous state to
 * compare against (first sync for a repository).
 */
function computeTrend(
  previousState: Map<string, { status: SecurityFindingStatus; severity: ReviewSeverity }>,
  previousSyncAt: string | null,
  currentFindings: SecurityFinding[]
): SecuritySyncTrend | null {
  if (previousState.size === 0) return null;

  const currentByFingerprint = new Map<string, SecurityFinding>();
  for (const finding of currentFindings) {
    currentByFingerprint.set(finding.fingerprint, finding);
  }

  let newFindings = 0;
  let resolvedFindings = 0;
  let reopenedFindings = 0;
  let severityChanges = 0;

  const previousSeverityCounts: Record<ReviewSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const previousStatusCounts: Record<SecurityFindingStatus, number> = {
    open: 0, triaged: 0, "fix-proposed": 0, "fix-validated": 0, "pr-open": 0, resolved: 0, dismissed: 0
  };

  for (const [fingerprint, prev] of previousState) {
    previousSeverityCounts[prev.severity] += 1;
    previousStatusCounts[prev.status] += 1;

    const current = currentByFingerprint.get(fingerprint);
    if (!current) continue; // stale finding — not in current sync

    const prevOpen = OPEN_OR_TRIAGED.has(prev.status);
    const currOpen = OPEN_OR_TRIAGED.has(current.status);
    if (prevOpen && !currOpen) resolvedFindings += 1;
    else if (!prevOpen && currOpen) reopenedFindings += 1;

    if (prev.severity !== current.severity) severityChanges += 1;
  }

  for (const finding of currentFindings) {
    if (!previousState.has(finding.fingerprint)) newFindings += 1;
  }

  const currentSeverityCounts: Record<ReviewSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const currentStatusCounts: Record<SecurityFindingStatus, number> = {
    open: 0, triaged: 0, "fix-proposed": 0, "fix-validated": 0, "pr-open": 0, resolved: 0, dismissed: 0
  };
  for (const finding of currentFindings) {
    currentSeverityCounts[finding.severity] += 1;
    currentStatusCounts[finding.status] += 1;
  }

  const bySeverityDelta: Record<ReviewSeverity, number> = {
    critical: previousSeverityCounts.critical - currentSeverityCounts.critical,
    high: previousSeverityCounts.high - currentSeverityCounts.high,
    medium: previousSeverityCounts.medium - currentSeverityCounts.medium,
    low: previousSeverityCounts.low - currentSeverityCounts.low,
    info: previousSeverityCounts.info - currentSeverityCounts.info
  };
  const byStatusDelta: Record<SecurityFindingStatus, number> = {
    open: previousStatusCounts.open - currentStatusCounts.open,
    triaged: previousStatusCounts.triaged - currentStatusCounts.triaged,
    "fix-proposed": previousStatusCounts["fix-proposed"] - currentStatusCounts["fix-proposed"],
    "fix-validated": previousStatusCounts["fix-validated"] - currentStatusCounts["fix-validated"],
    "pr-open": previousStatusCounts["pr-open"] - currentStatusCounts["pr-open"],
    resolved: previousStatusCounts.resolved - currentStatusCounts.resolved,
    dismissed: previousStatusCounts.dismissed - currentStatusCounts.dismissed
  };

  return {
    previousSyncAt,
    newFindings,
    resolvedFindings,
    reopenedFindings,
    severityChanges,
    bySeverityDelta,
    byStatusDelta
  };
}

const SEVERITY_RANK: Record<ReviewSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
  info: 0
};

const CLOSED_STATUSES: ReadonlySet<SecurityFindingStatus> = new Set(["resolved", "dismissed"]);

function summarizeFindings(findings: SecurityFinding[]): SecurityFindingsSummary {
  const summary: SecurityFindingsSummary = {
    total: findings.length,
    byCategory: {},
    bySeverity: {},
    byStatus: {},
    byProvider: {}
  };
  for (const finding of findings) {
    summary.byCategory[finding.category] = (summary.byCategory[finding.category] ?? 0) + 1;
    summary.bySeverity[finding.severity] = (summary.bySeverity[finding.severity] ?? 0) + 1;
    summary.byStatus[finding.status] = (summary.byStatus[finding.status] ?? 0) + 1;
    summary.byProvider[finding.source.provider] = (summary.byProvider[finding.source.provider] ?? 0) + 1;
  }
  return summary;
}

function evaluateGate(findings: SecurityFinding[], minSeverity: ReviewSeverity): SecurityGateResult {
  const threshold = SEVERITY_RANK[minSeverity];
  const violating = findings.filter(
    (finding) => SEVERITY_RANK[finding.severity] >= threshold && !CLOSED_STATUSES.has(finding.status)
  );
  return {
    minSeverity,
    openViolations: violating.length,
    violatingFingerprints: violating.slice(0, 100).map((finding) => finding.fingerprint),
    passed: violating.length === 0
  };
}
