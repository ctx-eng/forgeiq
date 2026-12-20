import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface IsolatedGitCheckout {
  root: string;
  baseSha: string;
  headSha: string;
  cleanup: () => Promise<void>;
}

export interface CreateIsolatedGitCheckoutOptions {
  repositoryUrl: string;
  baseSha: string;
  headSha: string;
  pullNumber?: number;
  parentDirectory?: string;
  installationToken?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface RunInIsolatedGitCheckoutOptions extends CreateIsolatedGitCheckoutOptions {
  analyze: (checkout: IsolatedGitCheckout) => Promise<unknown>;
}

export class IsolatedGitCheckoutError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "IsolatedGitCheckoutError";
  }
}

export function validateGitSha(value: unknown, field = "SHA"): string {
  if (typeof value !== "string" || !/^(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/.test(value)) {
    throw new IsolatedGitCheckoutError(`${field} must be a full 40 or 64 character hexadecimal Git SHA.`);
  }
  return value.toLowerCase();
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new IsolatedGitCheckoutError("The isolated Git checkout was aborted.", {
      cause: signal.reason
    });
  }
}

function validateRepositoryUrl(repositoryUrl: string): string {
  if (path.isAbsolute(repositoryUrl)) return repositoryUrl;
  if (repositoryUrl.startsWith("file://")) return repositoryUrl;
  const url = new URL(repositoryUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new IsolatedGitCheckoutError("repositoryUrl must be an HTTPS URL without credentials or query parameters.");
  }
  return repositoryUrl;
}

async function runGit(
  root: string,
  args: string[],
  signal: AbortSignal | undefined,
  timeoutMs: number
): Promise<string> {
  throwIfAborted(signal);
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
      signal,
      timeout: timeoutMs,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_CONFIG_NOSYSTEM: "1"
      }
    });
    return stdout.trim();
  } catch (error) {
    throwIfAborted(signal);
    const message = error instanceof Error ? error.message : String(error);
    throw new IsolatedGitCheckoutError(`Git command failed: ${message}`, { cause: error });
  }
}

/**
 * Creates a disposable, detached checkout at exactly the supplied head SHA.
 * Repository hooks are disabled and package lifecycle scripts are never invoked.
 */
export async function createIsolatedGitCheckout(
  options: CreateIsolatedGitCheckoutOptions
): Promise<IsolatedGitCheckout> {
  const baseSha = validateGitSha(options.baseSha, "baseSha");
  const headSha = validateGitSha(options.headSha, "headSha");
  const repositoryUrl = validateRepositoryUrl(options.repositoryUrl);
  const timeoutMs = options.timeoutMs ?? 120_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 3_600_000) {
    throw new IsolatedGitCheckoutError("timeoutMs must be an integer between 1 and 3600000.");
  }
  throwIfAborted(options.signal);

  const parentDirectory = options.parentDirectory
    ? path.resolve(options.parentDirectory)
    : os.tmpdir();
  const root = await mkdtemp(path.join(parentDirectory, "forgeiq-pr-"));
  let cleaned = false;
  const cleanup = async (): Promise<void> => {
    if (cleaned) return;
    cleaned = true;
    await rm(root, { recursive: true, force: true });
  };

  try {
    await runGit(root, [
      "-c", "core.hooksPath=/dev/null",
      "init", "--quiet"
    ], options.signal, timeoutMs);
    await runGit(root, [
      "-c", "core.hooksPath=/dev/null",
      "remote", "add", "origin", repositoryUrl
    ], options.signal, timeoutMs);

    const fetchArgs = ["-c", "core.hooksPath=/dev/null"];
    if (options.installationToken?.trim()) {
      fetchArgs.push(
        "-c",
        `http.extraHeader=Authorization: Bearer ${options.installationToken.trim()}`
      );
    }
    fetchArgs.push("fetch", "--quiet", "--no-tags", "--depth=1", "origin");
    if (options.pullNumber !== undefined) {
      if (!Number.isSafeInteger(options.pullNumber) || options.pullNumber < 1) {
        throw new IsolatedGitCheckoutError("pullNumber must be a positive integer.");
      }
      fetchArgs.push(`refs/pull/${options.pullNumber}/head`);
    } else {
      fetchArgs.push(headSha);
    }
    fetchArgs.push(baseSha);
    await runGit(root, fetchArgs, options.signal, timeoutMs);

    await runGit(root, [
      "-c", "core.hooksPath=/dev/null",
      "checkout", "--quiet", "--detach", "--force", headSha
    ], options.signal, timeoutMs);

    const actualHead = validateGitSha(
      await runGit(root, ["rev-parse", "HEAD"], options.signal, timeoutMs),
      "checked out HEAD"
    );
    if (actualHead !== headSha) {
      throw new IsolatedGitCheckoutError(
        `Checked out HEAD ${actualHead} does not match expected head SHA ${headSha}.`
      );
    }

    const baseObject = await runGit(
      root,
      ["cat-file", "-e", `${baseSha}^{commit}`],
      options.signal,
      timeoutMs
    ).then(() => true).catch(() => false);
    if (!baseObject) {
      throw new IsolatedGitCheckoutError(`Base SHA ${baseSha} is not present in the isolated snapshot.`);
    }

    return { root, baseSha, headSha, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function withIsolatedGitCheckout<T>(
  options: RunInIsolatedGitCheckoutOptions
): Promise<T> {
  const checkout = await createIsolatedGitCheckout(options);
  try {
    throwIfAborted(options.signal);
    return await options.analyze(checkout) as T;
  } finally {
    await checkout.cleanup();
  }
}

// Shorter descriptive aliases for host integrations.
export const checkoutExactGitSha = createIsolatedGitCheckout;
export const withIsolatedPullRequestCheckout = withIsolatedGitCheckout;
