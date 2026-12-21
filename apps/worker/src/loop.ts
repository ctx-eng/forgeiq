import type { RunGitHubReviewWorkerOnceResult } from "@forgeiq/github";

export interface WorkerLoopOptions<T = RunGitHubReviewWorkerOnceResult> {
  runOnce: () => Promise<T>;
  pollIntervalMs: number;
  onError?: (error: unknown) => void;
  setTimeout?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimeout?: (timer: ReturnType<typeof setTimeout>) => void;
}

/**
 * Generic periodic worker loop: runs `runOnce` then sleeps `pollIntervalMs`,
 * repeating until `stop()` is called. Used for both the PR-review queue
 * worker and the remediation sweep.
 */
export class WorkerLoop<T = RunGitHubReviewWorkerOnceResult> {
  private stopping = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight: Promise<T> | undefined;

  constructor(private readonly options: WorkerLoopOptions<T>) {}

  stop(): void {
    this.stopping = true;
    if (this.timer !== undefined) {
      (this.options.clearTimeout ?? clearTimeout)(this.timer);
      this.timer = undefined;
    }
  }

  async waitForIdle(): Promise<void> {
    if (this.inFlight) await this.inFlight.catch(() => {});
  }

  async run(): Promise<void> {
    while (!this.stopping) {
      try {
        this.inFlight = this.options.runOnce();
        await this.inFlight;
      } catch (error) {
        this.options.onError?.(error);
      } finally {
        this.inFlight = undefined;
      }

      if (this.stopping) break;
      await new Promise<void>((resolve) => {
        this.timer = (this.options.setTimeout ?? setTimeout)(() => {
          this.timer = undefined;
          resolve();
        }, this.options.pollIntervalMs);
      });
    }
  }
}

/** Backwards-compatible alias for the PR-review worker loop. */
export interface GitHubReviewWorkerLoopOptions extends WorkerLoopOptions {}
export class GitHubReviewWorkerLoop extends WorkerLoop {}
