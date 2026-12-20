import type { CodeReviewResult, GitHubPullRequestSnapshot, ReviewSeverity } from "@forgeiq/contracts";

export interface GitHubCheckApiResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type GitHubCheckFetch = (url: string, init: {
  method: "GET" | "POST" | "PATCH";
  headers: Record<string, string>;
  body?: string;
}) => Promise<GitHubCheckApiResponse>;

export type GitHubReviewCheckMode = "advisory" | "blocking";

export interface GitHubReviewCheckPolicy {
  mode?: GitHubReviewCheckMode;
  /** Convenience form. When true, the check is blocking; advisory is the default. */
  blocking?: boolean;
  /** Lowest severity that fails a blocking check. Defaults to high. */
  blockingSeverityThreshold?: ReviewSeverity;
}

export type GitHubReviewCheckPolicyOption = GitHubReviewCheckPolicy | GitHubReviewCheckMode;

export interface PublishGitHubPullRequestCheckOptions {
  snapshot: GitHubPullRequestSnapshot;
  result: CodeReviewResult;
  deliveryId: string;
  token: string;
  policy?: GitHubReviewCheckPolicyOption;
  /** Explicit direct blocking switch; omitted/false remains advisory. */
  blocking?: boolean;
  blockingSeverityThreshold?: ReviewSeverity;
  apiBaseUrl?: string;
  fetch?: GitHubCheckFetch;
}

export type PublishGitHubPullRequestCheckResult =
  | { status: "published"; checkRunId: number | null; headSha: string; conclusion: "success" | "neutral" | "failure" }
  | { status: "updated"; checkRunId: number | null; headSha: string; conclusion: "success" | "neutral" | "failure" }
  | { status: "duplicate"; checkRunId: number | null; headSha: string; conclusion: "success" | "neutral" | "failure" }
  | { status: "stale"; headSha: string; currentHeadSha: string }
  | { status: "published_stale"; checkRunId: number | null; headSha: string; currentHeadSha: string; conclusion: "success" | "neutral" | "failure" }
  | { status: "published_freshness_unknown"; checkRunId: number | null; headSha: string; conclusion: "success" | "neutral" | "failure" }
  | { status: "closed" | "draft"; headSha: string };

export class GitHubCheckPublishError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "GitHubCheckPublishError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateIdentifier(value: string, label: string): string {
  if (!/^[A-Za-z0-9_.-]+$/.test(value) || value === "." || value === "..") {
    throw new Error("Invalid GitHub " + label + ".");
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

const severityRank: Record<ReviewSeverity, number> = {
  info: 1,
  low: 2,
  medium: 3,
  high: 4,
  critical: 5
};

export function mapReviewFindingsToCheckConclusion(
  result: CodeReviewResult,
  policy: GitHubReviewCheckPolicyOption = { mode: "advisory" }
): "success" | "neutral" | "failure" {
  if (result.summary.findings === 0) return "success";
  const normalized = typeof policy === "string" ? { mode: policy } : policy;
  const blocking = normalized.blocking === true || normalized.mode === "blocking";
  if (!blocking) return "neutral";
  const threshold = normalized.blockingSeverityThreshold ?? "high";
  const rank = severityRank[threshold];
  const blockingCount = Object.entries(result.summary.findingsBySeverity).reduce((count, [severity, total]) => {
    return count + (severityRank[severity as ReviewSeverity] >= rank ? total : 0);
  }, 0);
  return blockingCount > 0 ? "failure" : "success";
}

const defaultFetch: GitHubCheckFetch = async (url, init) => globalThis.fetch(url, init);

async function requestJson(
  fetchImpl: GitHubCheckFetch,
  url: string,
  token: string,
  method: "GET" | "POST" | "PATCH",
  body?: unknown
): Promise<unknown> {
  const response = await fetchImpl(url, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body === undefined ? {} : { "Content-Type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  if (!response.ok) {
    throw new GitHubCheckPublishError("GitHub check-runs API request failed (" + response.status + ").", response.status);
  }
  return response.json();
}

async function currentPullRequest(
  fetchImpl: GitHubCheckFetch,
  endpoint: string,
  token: string
): Promise<{ headSha: string; state: string; draft: boolean }> {
  const payload = await requestJson(fetchImpl, endpoint, token, "GET");
  if (!isRecord(payload) || !isRecord(payload.head)) {
    throw new GitHubCheckPublishError("GitHub returned an invalid pull-request head response.");
  }
  return {
    headSha: typeof payload.head.sha === "string" ? payload.head.sha : "",
    state: typeof payload.state === "string" ? payload.state : "unknown",
    draft: payload.draft === true
  };
}

function checkName(): string {
  return "ForgeIQ review";
}

function externalId(deliveryId: string): string {
  return "forgeiq:review:" + deliveryId;
}

function safeSummary(result: CodeReviewResult, headSha: string, deliveryId: string): string {
  const counts = result.summary.findingsBySeverity;
  return [
    "Review delivery: " + deliveryId,
    "Head SHA: " + headSha,
    "Files reviewed: " + result.summary.filesReviewed,
    "Findings: " + result.summary.findings
      + " (critical " + counts.critical
      + ", high " + counts.high
      + ", medium " + counts.medium
      + ", low " + counts.low
      + ", info " + counts.info + ")",
    "ForgeIQ automated reviews are advisory unless organization policy explicitly enables blocking."
  ].join("\n").slice(0, 65_000);
}

interface ExistingCheckRun {
  id: number | null;
  externalId: string | null;
}

async function findExistingCheckRun(
  fetchImpl: GitHubCheckFetch,
  endpoint: string,
  token: string,
  headSha: string,
  deliveryId: string
): Promise<ExistingCheckRun | null> {
  const payload = await requestJson(
    fetchImpl,
    endpoint + "/commits/" + encodeURIComponent(headSha)
      + "/check-runs?check_name=" + encodeURIComponent(checkName()) + "&filter=latest&per_page=100",
    token,
    "GET"
  );
  if (!isRecord(payload) || !Array.isArray(payload.check_runs)) {
    throw new GitHubCheckPublishError("GitHub returned an invalid check-runs response.");
  }
  const expectedExternalId = externalId(deliveryId);
  for (const item of payload.check_runs) {
    if (!isRecord(item)) continue;
    const itemHeadSha = typeof item.head_sha === "string" ? item.head_sha : null;
    if (itemHeadSha !== headSha) continue;
    const itemExternalId = typeof item.external_id === "string" ? item.external_id : null;
    if (itemExternalId === expectedExternalId) {
      return {
        id: typeof item.id === "number" && Number.isSafeInteger(item.id) ? item.id : null,
        externalId: itemExternalId
      };
    }
  }
  for (const item of payload.check_runs) {
    if (!isRecord(item)) continue;
    const itemHeadSha = typeof item.head_sha === "string" ? item.head_sha : null;
    if (itemHeadSha !== headSha) continue;
    if (typeof item.external_id !== "string" || !item.external_id.startsWith("forgeiq:review:")) continue;
    return {
      id: typeof item.id === "number" && Number.isSafeInteger(item.id) ? item.id : null,
      externalId: item.external_id
    };
  }
  return null;
}

/**
 * Creates or updates a host-facing check run for one exact PR head SHA.
 * The default policy is advisory. Blocking requires an explicit blocking policy.
 * Output intentionally contains counts and severity totals, never finding evidence or source text.
 */
export async function publishGitHubPullRequestCheckRun(
  options: PublishGitHubPullRequestCheckOptions
): Promise<PublishGitHubPullRequestCheckResult> {
  const owner = validateIdentifier(options.snapshot.repository.owner, "owner");
  const repository = validateIdentifier(options.snapshot.repository.name, "repository");
  if (!Number.isSafeInteger(options.snapshot.pullRequest.number) || options.snapshot.pullRequest.number < 1) {
    throw new Error("Pull request number must be a positive integer.");
  }
  if (!options.deliveryId || !/^[A-Za-z0-9-]{1,128}$/.test(options.deliveryId)) {
    throw new Error("A valid GitHub delivery ID is required.");
  }
  if (!options.token.trim()) throw new Error("A GitHub access token is required.");
  if (options.snapshot.pullRequest.state !== "open") return { status: "closed", headSha: options.snapshot.pullRequest.head.sha };
  if (options.snapshot.pullRequest.draft) return { status: "draft", headSha: options.snapshot.pullRequest.head.sha };

  const policy: GitHubReviewCheckPolicy = typeof options.policy === "string"
    ? { mode: options.policy }
    : { ...(options.policy ?? { mode: "advisory" }) };
  if (options.blocking === true) policy.blocking = true;
  if (options.blockingSeverityThreshold !== undefined) {
    policy.blockingSeverityThreshold = options.blockingSeverityThreshold;
  }
  if (policy.mode !== undefined && policy.mode !== "advisory" && policy.mode !== "blocking") {
    throw new Error("Check policy mode must be advisory or blocking.");
  }
  if (policy.blockingSeverityThreshold !== undefined
    && !Object.prototype.hasOwnProperty.call(severityRank, policy.blockingSeverityThreshold)) {
    throw new Error("Invalid blocking severity threshold.");
  }

  const apiBase = validateApiBase(options.apiBaseUrl ?? "https://api.github.com/");
  const pullEndpoint = apiBase + "/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repository)
    + "/pulls/" + options.snapshot.pullRequest.number;
  const repoEndpoint = apiBase + "/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repository);
  const fetchImpl = options.fetch ?? defaultFetch;

  const before = await currentPullRequest(fetchImpl, pullEndpoint, options.token);
  if (before.state !== "open") return { status: "closed", headSha: options.snapshot.pullRequest.head.sha };
  if (before.draft) return { status: "draft", headSha: options.snapshot.pullRequest.head.sha };
  if (before.headSha !== options.snapshot.pullRequest.head.sha) {
    return { status: "stale", headSha: options.snapshot.pullRequest.head.sha, currentHeadSha: before.headSha };
  }

  const conclusion = mapReviewFindingsToCheckConclusion(options.result, policy);
  const existing = await findExistingCheckRun(
    fetchImpl,
    repoEndpoint,
    options.token,
    options.snapshot.pullRequest.head.sha,
    options.deliveryId
  );
  if (existing?.externalId === externalId(options.deliveryId)) {
    return {
      status: "duplicate",
      checkRunId: existing.id,
      headSha: options.snapshot.pullRequest.head.sha,
      conclusion
    };
  }

  const latest = await currentPullRequest(fetchImpl, pullEndpoint, options.token);
  if (latest.state !== "open") return { status: "closed", headSha: options.snapshot.pullRequest.head.sha };
  if (latest.draft) return { status: "draft", headSha: options.snapshot.pullRequest.head.sha };
  if (latest.headSha !== options.snapshot.pullRequest.head.sha) {
    return { status: "stale", headSha: options.snapshot.pullRequest.head.sha, currentHeadSha: latest.headSha };
  }

  const payload = {
    name: checkName(),
    head_sha: options.snapshot.pullRequest.head.sha,
    status: "completed",
    conclusion,
    details_url: options.snapshot.pullRequest.htmlUrl,
    external_id: externalId(options.deliveryId),
    output: {
      title: "ForgeIQ automated code review",
      summary: safeSummary(options.result, options.snapshot.pullRequest.head.sha, options.deliveryId)
    }
  };

  let checkRunId: number | null;
  let status: "published" | "updated";
  if (existing !== null && existing.id !== null) {
    const updated = await requestJson(
      fetchImpl,
      repoEndpoint + "/check-runs/" + existing.id,
      options.token,
      "PATCH",
      payload
    );
    checkRunId = isRecord(updated) && typeof updated.id === "number" && Number.isSafeInteger(updated.id)
      ? updated.id
      : existing.id;
    status = "updated";
  } else {
    const created = await requestJson(
      fetchImpl,
      repoEndpoint + "/check-runs",
      options.token,
      "POST",
      payload
    );
    checkRunId = isRecord(created) && typeof created.id === "number" && Number.isSafeInteger(created.id)
      ? created.id
      : null;
    status = "published";
  }

  try {
    const after = await currentPullRequest(fetchImpl, pullEndpoint, options.token);
    if (after.headSha !== options.snapshot.pullRequest.head.sha) {
      return {
        status: "published_stale",
        checkRunId,
        headSha: options.snapshot.pullRequest.head.sha,
        currentHeadSha: after.headSha,
        conclusion
      };
    }
  } catch {
    return {
      status: "published_freshness_unknown",
      checkRunId,
      headSha: options.snapshot.pullRequest.head.sha,
      conclusion
    };
  }
  return { status, checkRunId, headSha: options.snapshot.pullRequest.head.sha, conclusion };
}

export const publishGitHubReviewCheckStatus = publishGitHubPullRequestCheckRun;
export const publishGitHubPullRequestCheckStatus = publishGitHubPullRequestCheckRun;
