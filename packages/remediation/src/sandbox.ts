import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Maximum stdout/stderr retained per stream to bound memory. */
const MAX_OUTPUT_CHARS = 256 * 1024;
/** Maximum size of a single collected file (lockfiles can be large). */
const MAX_COLLECTED_FILE_CHARS = 8 * 1024 * 1024;

export interface SandboxExecutionRequest {
  /** Full workspace file set (repo-relative path → content) to materialize. */
  files: Record<string, string>;
  /** Command argv to execute inside the sandbox (no shell). */
  command: string[];
  /** Working directory inside the sandbox image. */
  workdir?: string;
  /** Wall-clock timeout; the executor kills the container on expiry. */
  timeoutMs?: number;
  /** Container image; must already be pullable/cached on the host. */
  image?: string;
  /**
   * Workspace-relative paths to read back from the container after the
   * command exits (e.g. regenerated lockfiles). Missing paths are skipped.
   */
  collectPaths?: string[];
  /**
   * Container network mode. Defaults to "none"; "bridge" permits egress and
   * should only be used for fixed, non-repo-controlled commands such as
   * lockfile regeneration (`npm install --package-lock-only --ignore-scripts`).
   */
  network?: "none" | "bridge";
}

export interface SandboxExecutionResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
  /** Files collected via `collectPaths`, keyed by workspace-relative path. */
  files?: Record<string, string>;
}

/**
 * Executes untrusted repository code in an isolated environment. This is the
 * AI-004 trust boundary: patches and repo code are attacker-influenced, so
 * execution must be namespaced with no network, resource limits, and a hard
 * timeout — process-level timeouts alone are not a boundary.
 */
export interface SandboxExecutor {
  readonly name: string;
  execute(request: SandboxExecutionRequest): Promise<SandboxExecutionResult>;
}

function truncate(value: string): string {
  return value.length > MAX_OUTPUT_CHARS ? value.slice(0, MAX_OUTPUT_CHARS) : value;
}

async function materializeWorkspace(files: Record<string, string>, writable: boolean): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "forgeiq-sandbox-"));
  for (const [relativePath, content] of Object.entries(files)) {
    // Reject absolute paths and traversal — files come from patch output.
    const normalized = path.posix.normalize(relativePath);
    if (normalized.startsWith("..") || path.isAbsolute(normalized)) {
      await rm(root, { recursive: true, force: true });
      throw new Error(`unsafe sandbox path: ${relativePath}`);
    }
    const target = path.join(root, normalized);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, "utf8");
    if (writable) await chmod(target, 0o666);
  }
  // mkdtemp creates 0700 — the unprivileged container user must be able to
  // traverse and read the mounted workspace. When the container may write
  // (collectPaths), make dirs world-writable too.
  if (writable) {
    const stack = [root];
    while (stack.length > 0) {
      const dir = stack.pop()!;
      await chmod(dir, 0o777);
      const { readdir } = await import("node:fs/promises");
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) stack.push(path.join(dir, entry.name));
      }
    }
  } else {
    await chmod(root, 0o755);
  }
  return root;
}

export interface DockerSandboxOptions {
  /** Default container image when the request does not specify one. */
  defaultImage?: string;
  /** Default wall-clock timeout in ms. */
  defaultTimeoutMs?: number;
  /** Memory limit passed to `docker run --memory`. */
  memory?: string;
  /** CPU limit passed to `docker run --cpus`. */
  cpus?: string;
  /** PID limit passed to `docker run --pids-limit`. */
  pidsLimit?: number;
  /**
   * Maximum container executions per executor instance (OPS-005 cost
   * bound). Once exhausted, execute() throws.
   */
  maxExecutions?: number;
}

const DEFAULT_IMAGE = "node:22-alpine";
const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TIMEOUT_MS = 600_000;

/**
 * Sandbox executor backed by Docker. The container runs with:
 * - `--network none` (no egress — dependency installs and exfiltration blocked)
 * - `--read-only` root filesystem with a tmpfs `/tmp`
 * - non-root user, memory/CPU/PID limits, and `--rm` cleanup
 * - the workspace mounted read-only
 */
export class DockerSandboxExecutor implements SandboxExecutor {
  readonly name = "docker";
  private readonly defaultImage: string;
  private readonly defaultTimeoutMs: number;
  private readonly memory: string;
  private readonly cpus: string;
  private readonly pidsLimit: number;
  private readonly maxExecutions: number | undefined;
  private executions = 0;

  constructor(options: DockerSandboxOptions = {}) {
    this.defaultImage = options.defaultImage ?? DEFAULT_IMAGE;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.memory = options.memory ?? "512m";
    this.cpus = options.cpus ?? "1";
    this.pidsLimit = options.pidsLimit ?? 256;
    this.maxExecutions = options.maxExecutions;
  }

  async execute(request: SandboxExecutionRequest): Promise<SandboxExecutionResult> {
    if (request.command.length === 0) {
      throw new Error("sandbox command must not be empty");
    }
    if (this.maxExecutions !== undefined && this.executions >= this.maxExecutions) {
      throw new Error(`sandbox execution budget exhausted (${this.maxExecutions} runs)`);
    }
    this.executions += 1;
    const timeoutMs = Math.min(request.timeoutMs ?? this.defaultTimeoutMs, MAX_TIMEOUT_MS);
    const workdir = request.workdir ?? "/workspace";
    const collect = request.collectPaths !== undefined && request.collectPaths.length > 0;
    const workspace = await materializeWorkspace(request.files, collect);
    // Named container so a timed-out client can still force-remove the
    // container — killing `docker run` alone does not stop it.
    const containerName = `forgeiq-sbx-${randomUUID().slice(0, 8)}`;
    const started = Date.now();
    try {
      const network = request.network ?? "none";
      const args = [
        "run", "--rm", "--name", containerName,
        "--network", network,
        "--read-only",
        "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m",
        "--memory", this.memory,
        "--cpus", this.cpus,
        "--pids-limit", String(this.pidsLimit),
        "--user", "65534:65534",
        "--env", "HOME=/tmp",
        "--workdir", workdir,
        "--volume", `${workspace}:${workdir}:${collect ? "rw" : "ro"}`,
        request.image ?? this.defaultImage,
        ...request.command
      ];
      let result: SandboxExecutionResult;
      try {
        const { stdout, stderr } = await execFileAsync("docker", args, {
          timeout: timeoutMs,
          maxBuffer: MAX_OUTPUT_CHARS * 4,
          killSignal: "SIGKILL"
        });
        result = {
          exitCode: 0,
          stdout: truncate(stdout),
          stderr: truncate(stderr),
          timedOut: false,
          durationMs: Date.now() - started
        };
      } catch (error) {
        const err = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string; killed?: boolean; signal?: string };
        const timedOut = err.killed === true || err.signal === "SIGTERM" || err.signal === "SIGKILL";
        if (timedOut) {
          // Best-effort container cleanup; ignore errors (container may
          // already be gone or the daemon unreachable).
          await execFileAsync("docker", ["rm", "-f", containerName], { timeout: 15_000 }).catch(() => undefined);
        }
        // docker run propagates the container exit code via the error's `code`
        // when execFile fails; exit code 0 containers never reach here.
        const exitCode = typeof err.code === "number" ? err.code : null;
        result = {
          exitCode: timedOut ? null : exitCode,
          stdout: truncate(err.stdout ?? ""),
          stderr: truncate(err.stderr ?? ""),
          timedOut,
          durationMs: Date.now() - started
        };
      }
      if (collect && result.exitCode === 0 && !result.timedOut) {
        const collected: Record<string, string> = {};
        for (const relativePath of request.collectPaths ?? []) {
          const normalized = path.posix.normalize(relativePath);
          if (normalized.startsWith("..") || path.isAbsolute(normalized)) continue;
          try {
            const content = await readFile(path.join(workspace, normalized), "utf8");
            if (content.length <= MAX_COLLECTED_FILE_CHARS) collected[normalized] = content;
          } catch {
            // Path absent or unreadable — skip.
          }
        }
        result.files = collected;
      }
      return result;
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }
}

/** Returns true when the docker CLI and daemon are usable. */
export async function dockerAvailable(): Promise<boolean> {
  try {
    await execFileAsync("docker", ["info", "--format", "{{.ServerVersion}}"], { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}
