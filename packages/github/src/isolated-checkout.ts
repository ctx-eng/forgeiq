import type { GitHubPullRequestSnapshot } from "@forgeiq/contracts";
import {
  withIsolatedGitCheckout,
  type IsolatedGitCheckout,
  IsolatedGitCheckoutError
} from "@forgeiq/git";

export interface WithIsolatedGitHubPullRequestCheckoutOptions {
  snapshot: GitHubPullRequestSnapshot;
  installationToken: string;
  analyze: (input: {
    checkout: IsolatedGitCheckout;
    snapshot: GitHubPullRequestSnapshot;
  }) => Promise<unknown>;
  signal?: AbortSignal;
  parentDirectory?: string;
  timeoutMs?: number;
  cloneUrl?: string;
  pullNumber?: number;
}

export interface CreateIsolatedGitHubPullRequestAnalyzerOptions<T = unknown> {
  analyzeCheckout: (input: {
    checkout: IsolatedGitCheckout;
    snapshot: GitHubPullRequestSnapshot;
  }) => Promise<T>;
  parentDirectory?: string;
  timeoutMs?: number;
  cloneUrlForSnapshot?: (snapshot: GitHubPullRequestSnapshot) => string | undefined;
}

export function createIsolatedGitHubPullRequestAnalyzer<T>(
  options: CreateIsolatedGitHubPullRequestAnalyzerOptions<T>
): (input: {
  snapshot: GitHubPullRequestSnapshot;
  installationToken: string;
  signal?: AbortSignal;
}) => Promise<T> {
  return async (input: {
    snapshot: GitHubPullRequestSnapshot;
    installationToken: string;
    signal?: AbortSignal;
  }): Promise<T> => withIsolatedGitHubPullRequestCheckout({
    snapshot: input.snapshot,
    installationToken: input.installationToken,
    ...(input.signal === undefined ? {} : { signal: input.signal }),
    ...(options.parentDirectory === undefined ? {} : { parentDirectory: options.parentDirectory }),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.cloneUrlForSnapshot === undefined
      ? {}
      : (() => {
          const cloneUrl = options.cloneUrlForSnapshot(input.snapshot);
          return cloneUrl === undefined ? {} : { cloneUrl };
        })()),
    analyze: async ({ checkout, snapshot }) => options.analyzeCheckout({ checkout, snapshot })
  }) as Promise<T>;
}

function validateIdentifier(value: string, field: string): string {
  if (!/^[A-Za-z0-9_.-]+$/.test(value) || value === "." || value === "..") {
    throw new IsolatedGitCheckoutError(`Invalid GitHub ${field}.`);
  }
  return value;
}

/** Runs a host analyzer in a disposable checkout of the exact PR snapshot. */
export async function withIsolatedGitHubPullRequestCheckout<T>(
  options: WithIsolatedGitHubPullRequestCheckoutOptions
): Promise<T> {
  if (!options.installationToken.trim()) {
    throw new IsolatedGitCheckoutError("A GitHub installation token is required.");
  }

  const owner = validateIdentifier(options.snapshot.repository.owner, "repository owner");
  const repository = validateIdentifier(options.snapshot.repository.name, "repository name");
  const expectedFullName = `${owner}/${repository}`.toLowerCase();
  if (options.snapshot.repository.fullName.toLowerCase() !== expectedFullName) {
    throw new IsolatedGitCheckoutError("GitHub snapshot repository fields do not match the tenant identity.");
  }
  if (!Number.isSafeInteger(options.snapshot.pullRequest.number)
    || options.snapshot.pullRequest.number < 1) {
    throw new IsolatedGitCheckoutError("GitHub snapshot pull request number is invalid.");
  }
  if (options.snapshot.pullRequest.state !== "open" || options.snapshot.pullRequest.draft) {
    throw new IsolatedGitCheckoutError("Only open, non-draft pull requests may be checked out for analysis.");
  }

  const cloneUrl = options.cloneUrl
    ?? `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}.git`;
  const parsedCloneUrl = new URL(cloneUrl);
  if (parsedCloneUrl.protocol !== "https:"
    || parsedCloneUrl.username
    || parsedCloneUrl.password
    || parsedCloneUrl.search
    || parsedCloneUrl.hash
    || parsedCloneUrl.hostname.toLowerCase() !== "github.com") {
    throw new IsolatedGitCheckoutError("cloneUrl must be an HTTPS github.com repository URL.");
  }
  const clonePath = parsedCloneUrl.pathname.replace(/\/+$/, "").replace(/\.git$/, "");
  const expectedPath = `/${encodeURIComponent(owner).toLowerCase()}/${encodeURIComponent(repository).toLowerCase()}`;
  if (clonePath.toLowerCase() !== expectedPath) {
    throw new IsolatedGitCheckoutError("cloneUrl does not belong to the snapshot repository tenant.");
  }

  return withIsolatedGitCheckout({
    repositoryUrl: cloneUrl,
    baseSha: options.snapshot.pullRequest.base.sha,
    headSha: options.snapshot.pullRequest.head.sha,
    pullNumber: options.pullNumber ?? options.snapshot.pullRequest.number,
    ...(options.parentDirectory === undefined ? {} : { parentDirectory: options.parentDirectory }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    installationToken: options.installationToken,
    analyze: async (checkout) => options.analyze({ checkout, snapshot: options.snapshot })
  }) as Promise<T>;
}
