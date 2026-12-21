import type { RemediationJob, RemediationState, StateTransition } from "./types.js";

const ALLOWED_TRANSITIONS: Record<RemediationState, ReadonlySet<RemediationState>> = {
  // A job is created directly in "planned"; terminal-ish states may restart
  // only through explicit re-planning (not modeled yet — keep strict).
  planned: new Set(["patch-generated", "escalated", "failed", "rejected"]),
  "patch-generated": new Set(["validating", "failed", "rejected"]),
  validating: new Set(["validated", "failed", "rejected"]),
  validated: new Set(["approved", "escalated", "failed", "rejected"]),
  approved: new Set(["published", "failed", "rejected"]),
  published: new Set(),
  failed: new Set(),
  rejected: new Set(),
  escalated: new Set()
};

export class RemediationStateError extends Error {
  constructor(from: RemediationState, to: RemediationState) {
    super(`Invalid remediation transition: ${from} → ${to}.`);
    this.name = "RemediationStateError";
  }
}

export function canTransition(from: RemediationState, to: RemediationState): boolean {
  return ALLOWED_TRANSITIONS[from].has(to);
}

export function transition(
  job: RemediationJob,
  to: RemediationState,
  meta: { actor?: string; note?: string; now?: Date } = {}
): RemediationJob {
  if (!canTransition(job.state, to)) throw new RemediationStateError(job.state, to);
  const at = (meta.now ?? new Date()).toISOString();
  const entry: StateTransition = {
    from: job.state,
    to,
    at,
    ...(meta.actor ? { actor: meta.actor } : {}),
    ...(meta.note ? { note: meta.note } : {})
  };
  return {
    ...job,
    state: to,
    history: [...job.history, entry],
    updatedAt: at
  };
}

export function createRemediationJob(options: {
  id: string;
  repository: string;
  findingFingerprint: string;
  now?: Date;
}): RemediationJob {
  const now = (options.now ?? new Date()).toISOString();
  return {
    id: options.id,
    repository: options.repository,
    findingFingerprint: options.findingFingerprint,
    state: "planned",
    history: [{ from: "planned", to: "planned", at: now, note: "job created" }],
    createdAt: now,
    updatedAt: now
  };
}
