import type { GitHubPullRequestReviewJob } from "./worker.js";

export type GitHubReviewObservationType =
  | "webhook_received"
  | "webhook_queued"
  | "webhook_duplicate"
  | "webhook_ignored"
  | "webhook_rejected"
  | "worker_heartbeat"
  | "job_claimed"
  | "job_heartbeat"
  | "job_acknowledged"
  | "job_retried"
  | "job_dead_lettered"
  | "lease_lost"
  | "review_outcome";

export interface GitHubReviewCorrelation {
  deliveryId: string;
  installationId: number;
  repository: string;
  pullRequestNumber: number;
}

export interface GitHubReviewObservation {
  type: GitHubReviewObservationType;
  correlation?: GitHubReviewCorrelation;
  workerId?: string;
  attempt?: number;
  outcome?: string;
}

/** Callbacks receive fixed event names and allowlisted metadata, never request bodies or secrets. */
export type GitHubReviewObserver = (observation: GitHubReviewObservation) => void;

export function correlationForJob(job: GitHubPullRequestReviewJob): GitHubReviewCorrelation {
  return {
    deliveryId: job.deliveryId,
    installationId: job.event.installationId ?? 0,
    repository: job.event.repository.fullName,
    pullRequestNumber: job.event.pullRequest.number
  };
}

export function observeSafely(
  observer: GitHubReviewObserver | undefined,
  observation: GitHubReviewObservation
): void {
  try {
    observer?.(observation);
  } catch {
    // Telemetry must not change queue or webhook processing outcomes.
  }
}
