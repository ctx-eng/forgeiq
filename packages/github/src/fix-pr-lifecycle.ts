import { GitHubApiError, type GitHubFetch } from "./pull-request.js";

export interface GitHubLifecycleFetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type GitHubLifecycleFetch = (
  url: string,
  init: {
    method: "GET" | "POST" | "PATCH";
    headers: Record<string, string>;
    body?: string;
  }
) => Promise<GitHubLifecycleFetchResponse>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateIdentifier(value: string, name: string): string {
  if (!/^[A-Za-z0-9_.-]+$/.test(value) || value === "." || value === "..") {
    throw new Error(`Invalid GitHub ${name}.`);
  }
  return value;
}

function resolveApiBase(apiBaseUrl: string | undefined): string {
  const base = new URL(apiBaseUrl ?? "https://api.github.com/");
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw new Error("GitHub API base URL must use HTTPS and must not contain credentials, query parameters or a fragment.");
  }
  return base.toString().replace(/\/$/, "");
}

function lifecycleHeaders(token: string): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json"
  };
}

async function parseJson(response: GitHubLifecycleFetchResponse, endpoint: string): Promise<unknown> {
  if (!response.ok) {
    throw new GitHubApiError(`GitHub API request failed (${response.status}) for ${endpoint}.`, response.status);
  }
  return response.json();
}

const defaultLifecycleFetch: GitHubLifecycleFetch = async (url, init) => globalThis.fetch(url, init);

// ---------------------------------------------------------------------------
// PR-005: publish a remediation validation check run on the fix head commit
// ---------------------------------------------------------------------------

export interface CreateRemediationCheckRunOptions {
  owner: string;
  repository: string;
  token: string;
  apiBaseUrl?: string;
  /** Head commit SHA of the fix branch. */
  headSha: string;
  /** Check run name (default "forgeiq/remediation-validation"). */
  name?: string;
  /** PR URL the check should link to. */
  detailsUrl?: string;
  /** Short summary shown in the checks UI. */
  summary?: string;
  fetch?: GitHubLifecycleFetch;
}

export interface RemediationCheckRunResult {
  checkRunId: number;
  headSha: string;
  conclusion: "success";
}

/**
 * Publishes a completed 'success' check run recording that ForgeIQ's
 * deterministic validation passed for a remediation commit. Advisory only —
 * it never gates merges by itself.
 */
export async function createRemediationCheckRun(
  options: CreateRemediationCheckRunOptions
): Promise<RemediationCheckRunResult> {
  const owner = validateIdentifier(options.owner, "owner");
  const repository = validateIdentifier(options.repository, "repository");
  if (!options.token.trim()) throw new Error("A GitHub access token is required.");
  if (!/^[0-9a-fA-F]{40}$/.test(options.headSha)) {
    throw new Error("headSha must be a full 40-character commit SHA.");
  }
  const apiBase = resolveApiBase(options.apiBaseUrl);
  const fetchImpl = options.fetch ?? defaultLifecycleFetch;
  const endpoint = `${apiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/check-runs`;
  const data = await parseJson(await fetchImpl(endpoint, {
    method: "POST",
    headers: lifecycleHeaders(options.token),
    body: JSON.stringify({
      name: options.name ?? "forgeiq/remediation-validation",
      head_sha: options.headSha.toLowerCase(),
      status: "completed",
      conclusion: "success",
      ...(options.detailsUrl ? { details_url: options.detailsUrl } : {}),
      output: {
        title: "ForgeIQ remediation validation passed",
        summary: options.summary
          ?? "Deterministic patch validation and independent review passed. Human review is still required."
      }
    })
  }), endpoint);
  if (!isRecord(data)) throw new Error("GitHub API returned an invalid check-run response.");
  const id = data.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id)) {
    throw new Error("GitHub API response is missing check-run id.");
  }
  return { checkRunId: id, headSha: options.headSha.toLowerCase(), conclusion: "success" };
}

// ---------------------------------------------------------------------------
// PR-007: poll pull-request merge state for finding lifecycle tracking
// ---------------------------------------------------------------------------

export interface PullRequestMergeState {
  state: "open" | "closed";
  merged: boolean;
  mergedAt: string | null;
  htmlUrl: string;
}

export interface FetchPullRequestMergeStateOptions {
  owner: string;
  repository: string;
  pullNumber: number;
  token: string;
  apiBaseUrl?: string;
  fetch?: GitHubFetch;
}

const defaultGetFetch: GitHubFetch = async (url, init) => globalThis.fetch(url, init);

/** Fetches the merge state of a pull request (merged flag + merged_at). */
export async function fetchPullRequestMergeState(
  options: FetchPullRequestMergeStateOptions
): Promise<PullRequestMergeState> {
  const owner = validateIdentifier(options.owner, "owner");
  const repository = validateIdentifier(options.repository, "repository");
  if (!Number.isSafeInteger(options.pullNumber) || options.pullNumber < 1) {
    throw new Error("pullNumber must be a positive integer.");
  }
  if (!options.token.trim()) throw new Error("A GitHub access token is required.");
  const apiBase = resolveApiBase(options.apiBaseUrl);
  const fetchImpl = (options.fetch ?? defaultGetFetch) as GitHubLifecycleFetch;
  const endpoint = `${apiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/pulls/${options.pullNumber}`;
  const data = await parseJson(await fetchImpl(endpoint, {
    method: "GET",
    headers: lifecycleHeaders(options.token)
  }), endpoint);
  if (!isRecord(data)) throw new Error("GitHub API returned an invalid pull-request response.");
  return {
    state: data.state === "closed" ? "closed" : "open",
    merged: data.merged === true,
    mergedAt: typeof data.merged_at === "string" ? data.merged_at : null,
    htmlUrl: typeof data.html_url === "string" ? data.html_url : ""
  };
}
