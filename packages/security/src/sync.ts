import {
  fetchGitHubCodeScanningAlerts,
  fetchGitHubDependabotAlerts,
  type FetchGitHubSecurityAlertsOptions,
  type GitHubAlertFetch
} from "./github-alerts.js";
import type { SecurityFindingsStore } from "./store.js";
import type {
  SecurityAlertProvider,
  SecurityFinding,
  SecurityFindingStatus,
  SecurityProviderSyncResult,
  SecuritySyncReport,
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
  "code-scanning": "github:code-scanning"
};

export interface SyncRepositorySecurityAlertsOptions
  extends Omit<FetchGitHubSecurityAlertsOptions, "fetch"> {
  providers?: SecurityAlertProvider[];
  fetch?: GitHubAlertFetch;
  store: SecurityFindingsStore;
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

async function syncProvider(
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
    : await fetchGitHubCodeScanningAlerts(fetchOptions);
  result.fetched = findings.length;

  const mergedFindings: SecurityFinding[] = [];
  for (const incoming of findings) {
    const existing = await options.store.findByFingerprint(incoming.fingerprint);
    const merged = mergeFinding(existing, incoming);
    const changed = !existing || findingContentKey(existing) !== findingContentKey(merged);
    await options.store.upsert(merged);
    seen.add(merged.fingerprint);
    if (!existing) result.created += 1;
    else if (changed) result.updated += 1;
    else result.unchanged += 1;
    mergedFindings.push(merged);
  }
  return { result, findings: mergedFindings };
}

/**
 * Synchronizes GitHub security alerts (Dependabot and/or code scanning) into
 * the findings store. Idempotent: repeated syncs deduplicate on the stable
 * fingerprint and only report real content changes as updates.
 *
 * Findings absent from a provider response are reported as `stale` but never
 * auto-dismissed — upstream disappearance alone is not proof of resolution.
 */
export async function syncRepositorySecurityAlerts(
  options: SyncRepositorySecurityAlertsOptions
): Promise<SecuritySyncReport> {
  const providers = options.providers ?? ["dependabot", "code-scanning"];
  if (providers.length === 0) throw new Error("At least one security alert provider is required.");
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

  for (const provider of providers) {
    try {
      const synced = await syncProvider(provider, options, seen);
      providerResults.push(synced.result);
      mergedFindings.push(...synced.findings);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${provider}: ${message}`);
      providerResults.push({ provider, fetched: 0, created: 0, updated: 0, unchanged: 0, error: message });
    }
  }

  if (providerResults.length > 0 && providerResults.every((result) => result.error !== undefined)) {
    throw new Error(`All security alert providers failed to sync: ${errors.join("; ")}`);
  }

  const syncedSourceNames = new Set(providers.map((provider) => PROVIDER_SOURCE_NAMES[provider]));
  const stored = await options.store.listByRepository(repository);
  const stale: StaleSecurityFinding[] = stored
    .filter((finding) => syncedSourceNames.has(finding.source.provider) && !seen.has(finding.fingerprint))
    .map((finding) => ({
      fingerprint: finding.fingerprint,
      status: finding.status,
      lastSeenAt: finding.lastSeenAt
    }));

  return {
    schemaVersion: "0.1.0",
    generatedAt: syncStartedAt,
    repository,
    providers: providerResults,
    findings: mergedFindings,
    stale
  };
}
