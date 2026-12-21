import { GitHubApiError } from "./pull-request.js";

interface GitHubWriteFetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type GitHubWriteFetch = (
  url: string,
  init: {
    method: "GET" | "POST" | "PUT" | "PATCH";
    headers: Record<string, string>;
    body?: string;
  }
) => Promise<GitHubWriteFetchResponse>;

export interface FixPullRequestFile {
  /** Repository-relative path; full new file content. */
  path: string;
  content: string;
}

export interface PublishFixPullRequestOptions {
  owner: string;
  repository: string;
  token: string;
  apiBaseUrl?: string;
  /** Base branch the fix targets (e.g. "main"). */
  baseRef?: string;
  /** Commit SHA the patch was validated against. Fetched from baseRef when omitted. */
  baseSha?: string;
  /** Branch name to create/update, e.g. "forgeiq/fix-<fingerprint>". */
  branch: string;
  title: string;
  body: string;
  commitMessage: string;
  files: FixPullRequestFile[];
  /** Open PRs are created as drafts by default; set false to publish ready-for-review. */
  draft?: boolean;
  fetch?: GitHubWriteFetch;
}

export interface PublishFixPullRequestResult {
  branch: string;
  commitSha: string;
  baseSha: string;
  pullRequestNumber: number;
  pullRequestUrl: string;
  pullRequestHtmlUrl: string;
  /** True when this call created the pull request; false when an open PR already existed. */
  createdPullRequest: boolean;
}

const defaultWriteFetch: GitHubWriteFetch = async (url, init) => globalThis.fetch(url, init);

const SAFE_BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
const SAFE_PATH = /^(?!\/)(?!.*\.\.)[A-Za-z0-9._\/-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`GitHub API response is missing ${field}.`);
  }
  return value;
}

async function parseJsonResponse(response: GitHubWriteFetchResponse, endpoint: string): Promise<unknown> {
  if (!response.ok) {
    throw new GitHubApiError(`GitHub API request failed (${response.status}) for ${endpoint}.`, response.status);
  }
  return response.json();
}

function validateIdentifier(value: string, name: string): string {
  if (!/^[A-Za-z0-9_.-]+$/.test(value) || value === "." || value === "..") {
    throw new Error(`Invalid GitHub ${name}.`);
  }
  return value;
}

/**
 * Publishes a validated remediation patch as a fix branch + pull request via
 * the Git Data API. Never merges; the PR is a draft unless `draft: false`.
 * Idempotent: if an open PR already exists for the branch it is returned.
 */
export async function publishFixPullRequest(
  options: PublishFixPullRequestOptions
): Promise<PublishFixPullRequestResult> {
  const owner = validateIdentifier(options.owner, "owner");
  const repository = validateIdentifier(options.repository, "repository");
  if (!options.token.trim()) throw new Error("A GitHub access token is required.");
  if (!SAFE_BRANCH.test(options.branch) || options.branch.includes("..")) {
    throw new Error(`Invalid fix branch name '${options.branch}'.`);
  }
  if (options.files.length === 0) throw new Error("Cannot publish a fix PR with no files.");
  for (const file of options.files) {
    if (!SAFE_PATH.test(file.path)) throw new Error(`Invalid patch file path '${file.path}'.`);
  }

  const baseUrl = new URL(options.apiBaseUrl ?? "https://api.github.com/");
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
    throw new Error("GitHub API base URL must use HTTPS and must not contain credentials, query parameters or a fragment.");
  }
  const apiBase = baseUrl.toString().replace(/\/$/, "");
  const fetchImpl = options.fetch ?? defaultWriteFetch;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${options.token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json"
  };
  const repoEndpoint = `${apiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`;
  const baseRef = options.baseRef ?? "main";
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(baseRef) || baseRef.includes("..")) {
    throw new Error(`Invalid base ref '${baseRef}'.`);
  }

  async function request(
    method: "GET" | "POST" | "PUT" | "PATCH",
    endpoint: string,
    body?: unknown
  ): Promise<unknown> {
    const response = await fetchImpl(endpoint, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    return parseJsonResponse(response, endpoint);
  }

  // Resolve the base commit the patch was validated against.
  let baseSha = options.baseSha;
  if (!baseSha) {
    const refEndpoint = `${repoEndpoint}/git/ref/heads/${baseRef}`;
    const refData = await request("GET", refEndpoint);
    if (!isRecord(refData) || !isRecord(refData.object)) throw new Error("GitHub API returned an invalid ref response.");
    baseSha = requiredString(refData.object.sha, "ref.object.sha");
  }
  if (!/^[0-9a-fA-F]{40}$/.test(baseSha)) throw new Error("baseSha must be a full 40-character commit SHA.");
  const normalizedBaseSha = baseSha.toLowerCase();

  // Create the tree, commit, and update the fix branch.
  const treeData = await request("POST", `${repoEndpoint}/git/trees`, {
    base_tree: normalizedBaseSha,
    tree: options.files.map((file) => ({
      path: file.path,
      mode: "100644",
      type: "blob",
      content: file.content
    }))
  });
  const treeSha = requiredString(isRecord(treeData) ? treeData.sha : null, "tree.sha");

  const commitData = await request("POST", `${repoEndpoint}/git/commits`, {
    message: options.commitMessage,
    tree: treeSha,
    parents: [normalizedBaseSha]
  });
  const commitSha = requiredString(isRecord(commitData) ? commitData.sha : null, "commit.sha");

  // Create the ref; if it already exists (422), fast-forward it to the new commit.
  const refCreate = await fetchImpl(`${repoEndpoint}/git/refs`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ref: `refs/heads/${options.branch}`, sha: commitSha })
  });
  if (!refCreate.ok && refCreate.status !== 422) {
    await parseJsonResponse(refCreate, `${repoEndpoint}/git/refs`);
  }
  if (!refCreate.ok) {
    await request("PATCH", `${repoEndpoint}/git/refs/heads/${options.branch}`, { sha: commitSha, force: false });
  }

  // Duplicate-PR protection: reuse an existing open PR for this head branch.
  const pullsEndpoint = `${repoEndpoint}/pulls?state=open&head=${encodeURIComponent(`${owner}:${options.branch}`)}`;
  const pullsData = await request("GET", pullsEndpoint);
  if (Array.isArray(pullsData) && pullsData.length > 0) {
    const existing = pullsData[0];
    if (!isRecord(existing)) throw new Error("GitHub API returned an invalid pull-request list response.");
    return {
      branch: options.branch,
      commitSha,
      baseSha: normalizedBaseSha,
      pullRequestNumber: Number(existing.number),
      pullRequestUrl: requiredString(existing.url, "pulls[0].url"),
      pullRequestHtmlUrl: requiredString(existing.html_url, "pulls[0].html_url"),
      createdPullRequest: false
    };
  }

  const prData = await request("POST", `${repoEndpoint}/pulls`, {
    title: options.title,
    head: options.branch,
    base: baseRef,
    body: options.body,
    draft: options.draft ?? true
  });
  if (!isRecord(prData)) throw new Error("GitHub API returned an invalid pull-request response.");
  return {
    branch: options.branch,
    commitSha,
    baseSha: normalizedBaseSha,
    pullRequestNumber: Number(prData.number),
    pullRequestUrl: requiredString(prData.url, "pulls.url"),
    pullRequestHtmlUrl: requiredString(prData.html_url, "pulls.html_url"),
    createdPullRequest: true
  };
}
