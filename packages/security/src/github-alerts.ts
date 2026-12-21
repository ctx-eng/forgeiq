import type { ReviewSeverity } from "@forgeiq/contracts";
import { computeSecurityFindingFingerprint } from "./fingerprint.js";
import type {
  SecurityAlertProvider,
  SecurityFinding,
  SecurityFindingStatus
} from "./types.js";

interface GitHubAlertFetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type GitHubAlertFetch = (
  url: string,
  init: { method: "GET"; headers: Record<string, string> }
) => Promise<GitHubAlertFetchResponse>;

export interface FetchGitHubSecurityAlertsOptions {
  owner: string;
  repository: string;
  token: string;
  apiBaseUrl?: string;
  fetch?: GitHubAlertFetch;
  /** Pages of 100 alerts to retrieve per provider. Defaults to 10 (1000 alerts). */
  maxPages?: number;
  now?: Date;
}

export class SecurityAlertApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "SecurityAlertApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function validateIdentifier(value: string, name: string): string {
  if (!/^[A-Za-z0-9_.-]+$/.test(value) || value === "." || value === "..") {
    throw new Error(`Invalid GitHub ${name}.`);
  }
  return value;
}

function validateApiBase(apiBaseUrl: string): string {
  const base = new URL(apiBaseUrl);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw new Error("GitHub API base URL must use HTTPS and must not contain credentials, query parameters or a fragment.");
  }
  return base.toString().replace(/\/$/, "");
}

const defaultFetch: GitHubAlertFetch = async (url, init) => globalThis.fetch(url, init);

function mapAlertState(state: unknown): SecurityFindingStatus {
  switch (state) {
    case "fixed":
    case "resolved":
      return "resolved";
    case "dismissed":
    case "auto_dismissed":
      return "dismissed";
    case "open":
    default:
      return "open";
  }
}

function mapAdvisorySeverity(value: unknown): ReviewSeverity {
  switch (value) {
    case "critical":
    case "high":
    case "medium":
    case "low":
      return value;
    default:
      return "medium";
  }
}

function mapCodeScanningSeverity(value: unknown): ReviewSeverity {
  switch (value) {
    case "critical":
    case "high":
    case "medium":
    case "low":
      return value;
    case "warning":
      return "medium";
    case "error":
      return "high";
    case "note":
      return "low";
    case "none":
      return "info";
    default:
      return "medium";
  }
}

function isoOrNow(value: unknown, now: Date): string {
  const text = stringOrNull(value);
  if (text !== null && Number.isFinite(Date.parse(text))) return new Date(text).toISOString();
  return now.toISOString();
}

interface AlertPageContext {
  apiBase: string;
  headers: Record<string, string>;
  fetchImpl: GitHubAlertFetch;
  maxPages: number;
  repositoryFullName: string;
  now: Date;
}

async function fetchAlertPages(
  context: AlertPageContext,
  path: string
): Promise<unknown[]> {
  const alerts: unknown[] = [];
  for (let page = 1; page <= context.maxPages; page += 1) {
    const endpoint = `${context.apiBase}${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`;
    const response = await context.fetchImpl(endpoint, { method: "GET", headers: context.headers });
    if (!response.ok) {
      throw new SecurityAlertApiError(
        `GitHub security alerts request failed (${response.status}) for ${endpoint}.`,
        response.status
      );
    }
    const data: unknown = await response.json();
    if (!Array.isArray(data)) {
      throw new SecurityAlertApiError("GitHub security API returned an invalid alerts response.");
    }
    alerts.push(...data);
    if (data.length < 100) break;
  }
  return alerts;
}

function alertContext(options: FetchGitHubSecurityAlertsOptions): AlertPageContext {
  if (!options.token.trim()) throw new Error("A GitHub access token is required.");
  const maxPages = options.maxPages ?? 10;
  if (!Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > 100) {
    throw new Error("maxPages must be an integer between 1 and 100.");
  }
  const owner = validateIdentifier(options.owner, "owner");
  const repository = validateIdentifier(options.repository, "repository");
  return {
    apiBase: validateApiBase(options.apiBaseUrl ?? "https://api.github.com/"),
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${options.token}`,
      "X-GitHub-Api-Version": "2022-11-28"
    },
    fetchImpl: options.fetch ?? defaultFetch,
    maxPages,
    repositoryFullName: `${owner}/${repository}`,
    now: options.now ?? new Date()
  };
}

// ---------------------------------------------------------------------------
// Dependabot alerts
// ---------------------------------------------------------------------------

export function mapDependabotAlert(raw: unknown, repository: string, now = new Date()): SecurityFinding {
  if (!isRecord(raw)) throw new Error("GitHub Dependabot alert entry is invalid.");
  const number = raw.number;
  if (!Number.isSafeInteger(number) || (number as number) < 1) {
    throw new Error("GitHub Dependabot alert is missing a valid number.");
  }
  const alertNumber = number as number;
  const dependency = isRecord(raw.dependency) ? raw.dependency : {};
  const pkg = isRecord(dependency.package) ? dependency.package : {};
  const advisory = isRecord(raw.security_advisory) ? raw.security_advisory : {};
  const vulnerability = isRecord(raw.security_vulnerability) ? raw.security_vulnerability : {};
  const firstPatched = isRecord(vulnerability.first_patched_version) ? vulnerability.first_patched_version : {};
  const ecosystem = stringOrNull(pkg.ecosystem) ?? "unknown";
  const packageName = stringOrNull(pkg.name) ?? "unknown";
  const manifestPath = stringOrNull(dependency.manifest_path);
  const severity = mapAdvisorySeverity(vulnerability.severity ?? advisory.severity);
  const summary = stringOrNull(advisory.summary) ?? `Dependabot alert #${alertNumber}`;
  const cveId = stringOrNull(advisory.cve_id);
  const ghsaId = stringOrNull(advisory.ghsa_id);
  const references = [
    ...(Array.isArray(advisory.references)
      ? advisory.references
          .map((ref) => (isRecord(ref) ? stringOrNull(ref.url) : null))
          .filter((url): url is string => url !== null)
      : []),
    ...(cveId ? [`https://nvd.nist.gov/vuln/detail/${cveId}`] : [])
  ];
  const htmlUrl = stringOrNull(raw.html_url);
  const ruleId = ghsaId ?? cveId ?? undefined;
  const fingerprint = computeSecurityFindingFingerprint({
    repository,
    provider: "github:dependabot",
    alertId: String(alertNumber)
  });
  const nowIso = now.toISOString();
  return {
    id: `dependabot:${repository}:${alertNumber}`,
    fingerprint,
    repository,
    commitSha: null,
    category: "dependency",
    source: {
      provider: "github:dependabot",
      alertId: String(alertNumber),
      ...(htmlUrl ? { externalUrl: htmlUrl } : {})
    },
    severity,
    confidence: 1,
    title: summary,
    description: stringOrNull(advisory.description) ?? summary,
    ...(manifestPath ? { location: { path: manifestPath } } : {}),
    evidence: {
      ...(ruleId ? { ruleId } : {}),
      ...(stringOrNull(vulnerability.vulnerable_version_range)
        ? { affectedVersion: stringOrNull(vulnerability.vulnerable_version_range)! }
        : {}),
      ...(stringOrNull(firstPatched.identifier)
        ? { fixedVersion: stringOrNull(firstPatched.identifier)! }
        : {}),
      references
    },
    status: mapAlertState(raw.state),
    payload: raw,
    createdAt: isoOrNow(raw.created_at, now),
    updatedAt: isoOrNow(raw.updated_at, now),
    lastSeenAt: nowIso
  };
}

/** Fetches all Dependabot alerts for a repository (all states) and normalizes them. */
export async function fetchGitHubDependabotAlerts(
  options: FetchGitHubSecurityAlertsOptions
): Promise<SecurityFinding[]> {
  const context = alertContext(options);
  const path = `/repos/${encodeURIComponent(context.repositoryFullName.split("/")[0]!)}/${encodeURIComponent(context.repositoryFullName.split("/")[1]!)}/dependabot/alerts`;
  const rawAlerts = await fetchAlertPages(context, path);
  return rawAlerts.map((alert) => mapDependabotAlert(alert, context.repositoryFullName, context.now));
}

// ---------------------------------------------------------------------------
// Secret scanning alerts
// ---------------------------------------------------------------------------

function mapSecretValidity(value: unknown): number {
  switch (value) {
    case "active":
      return 0.95;
    case "inactive":
      return 0.4;
    default:
      return 0.75;
  }
}

export function mapSecretScanningAlert(raw: unknown, repository: string, now = new Date()): SecurityFinding {
  if (!isRecord(raw)) throw new Error("GitHub secret scanning alert entry is invalid.");
  const number = raw.number;
  if (!Number.isSafeInteger(number) || (number as number) < 1) {
    throw new Error("GitHub secret scanning alert is missing a valid number.");
  }
  const alertNumber = number as number;
  const secretType = stringOrNull(raw.secret_type);
  const displayName = stringOrNull(raw.secret_type_display_name) ?? secretType ?? "unknown";
  const htmlUrl = stringOrNull(raw.html_url);
  const fingerprint = computeSecurityFindingFingerprint({
    repository,
    provider: "github:secret-scanning",
    alertId: String(alertNumber)
  });
  const nowIso = now.toISOString();
  const resolution = stringOrNull(raw.resolution);
  return {
    id: `secret-scanning:${repository}:${alertNumber}`,
    fingerprint,
    repository,
    commitSha: null,
    category: "secret",
    source: {
      provider: "github:secret-scanning",
      alertId: String(alertNumber),
      ...(htmlUrl ? { externalUrl: htmlUrl } : {})
    },
    severity: "high",
    confidence: mapSecretValidity(raw.validity),
    title: `Exposed secret: ${displayName}`,
    description:
      `GitHub secret scanning detected a ${displayName} credential in this repository. ` +
      "Rotate or revoke the credential; ForgeIQ never commits replacement secrets.",
    evidence: {
      ...(secretType ? { ruleId: secretType } : {}),
      references: htmlUrl ? [htmlUrl] : []
    },
    status: mapAlertState(raw.state),
    payload: {
      ...(isRecord(raw) ? raw : {}),
      ...(resolution ? { forgeiq_resolution: resolution } : {})
    },
    createdAt: isoOrNow(raw.created_at, now),
    updatedAt: isoOrNow(raw.updated_at, now),
    lastSeenAt: nowIso
  };
}

/** Fetches all secret scanning alerts for a repository and normalizes them. */
export async function fetchGitHubSecretScanningAlerts(
  options: FetchGitHubSecurityAlertsOptions
): Promise<SecurityFinding[]> {
  const context = alertContext(options);
  const [owner, name] = context.repositoryFullName.split("/") as [string, string];
  const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/secret-scanning/alerts`;
  const rawAlerts = await fetchAlertPages(context, path);
  return rawAlerts.map((alert) => mapSecretScanningAlert(alert, context.repositoryFullName, context.now));
}

// ---------------------------------------------------------------------------
// Code scanning alerts
// ---------------------------------------------------------------------------

export function mapCodeScanningAlert(raw: unknown, repository: string, now = new Date()): SecurityFinding {
  if (!isRecord(raw)) throw new Error("GitHub code scanning alert entry is invalid.");
  const number = raw.number;
  if (!Number.isSafeInteger(number) || (number as number) < 1) {
    throw new Error("GitHub code scanning alert is missing a valid number.");
  }
  const alertNumber = number as number;
  const rule = isRecord(raw.rule) ? raw.rule : {};
  const tool = isRecord(raw.tool) ? raw.tool : {};
  const instance = isRecord(raw.most_recent_instance) ? raw.most_recent_instance : {};
  const location = isRecord(instance.location) ? instance.location : {};

  const securityLevel = stringOrNull(rule.security_severity_level);
  const severity = securityLevel !== null
    ? mapCodeScanningSeverity(securityLevel)
    : mapCodeScanningSeverity(rule.severity);

  const ruleName = stringOrNull(rule.name);
  const ruleId = stringOrNull(rule.id);
  const toolName = stringOrNull(tool.name);
  const title = ruleName ?? ruleId ?? `Code scanning alert #${alertNumber}`;
  const description =
    stringOrNull(rule.description) ??
    stringOrNull(instance.message) ??
    stringOrNull(rule.help) ??
    title;
  const path = stringOrNull(location.path);
  const startLine = typeof location.start_line === "number" && Number.isSafeInteger(location.start_line)
    ? location.start_line
    : undefined;
  const endLine = typeof location.end_line === "number" && Number.isSafeInteger(location.end_line)
    ? location.end_line
    : undefined;
  const htmlUrl = stringOrNull(raw.html_url);
  const fingerprint = computeSecurityFindingFingerprint({
    repository,
    provider: "github:code-scanning",
    alertId: String(alertNumber)
  });
  const nowIso = now.toISOString();
  const references = htmlUrl ? [htmlUrl] : [];

  return {
    id: `code-scanning:${repository}:${alertNumber}`,
    fingerprint,
    repository,
    commitSha: stringOrNull(instance.commit_sha),
    category: "code-security",
    source: {
      provider: "github:code-scanning",
      alertId: String(alertNumber),
      ...(htmlUrl ? { externalUrl: htmlUrl } : {})
    },
    severity,
    confidence: 0.9,
    title,
    description,
    ...(path
      ? {
          location: {
            path,
            ...(startLine !== undefined ? { startLine } : {}),
            ...(endLine !== undefined ? { endLine } : {})
          }
        }
      : {}),
    evidence: {
      ...(ruleId ? { ruleId } : {}),
      references
    },
    status: mapAlertState(raw.state),
    payload: raw,
    createdAt: isoOrNow(raw.created_at, now),
    updatedAt: isoOrNow(raw.updated_at, now),
    lastSeenAt: nowIso
  };
}

/** Fetches all code scanning alerts for a repository (all states) and normalizes them. */
export async function fetchGitHubCodeScanningAlerts(
  options: FetchGitHubSecurityAlertsOptions
): Promise<SecurityFinding[]> {
  const context = alertContext(options);
  const [owner, name] = context.repositoryFullName.split("/") as [string, string];
  const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/code-scanning/alerts`;
  const rawAlerts = await fetchAlertPages(context, path);
  return rawAlerts.map((alert) => mapCodeScanningAlert(alert, context.repositoryFullName, context.now));
}

