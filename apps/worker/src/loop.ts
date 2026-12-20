import type { RunGitHubReviewWorkerOnceResult } from "@forgeiq/github";

export interface GitHubReviewWorkerLoopOptions {
  runOnce: () => Promise<RunGitHubReviewWorkerOnceResult>;
  pollIntervalMs: number;
  onError?: (error: unknown) => void;
  setTimeout?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimeout?: (timer: ReturnType<typeof setTimeout>) => void;
}

export class GitHubReviewWorkerLoop {
  private stopping = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight: Promise<RunGitHubReviewWorkerOnceResult> | undefined;

  constructor(private readonly options: GitHubReviewWorkerLoopOptions) {}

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
