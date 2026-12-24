import {
  PostgresRemediationAuditLog,
  PostgresRemediationJobStore,
  canTransition,
  publishRemediationJob as publishApprovedRemediationJob,
  transition,
} from "@forgeiq/remediation";
import type { RemediationJob, RemediationState } from "@forgeiq/remediation";
import type { Pool } from "pg";
import { recordAuditEvent } from "../audit";
import type { Principal } from "../auth";
import { asDatabaseError, requirePool } from "../db";
import { ForgeIQServiceError } from "../errors";

export const REMEDIATION_STATES: readonly RemediationState[] = [
  "planned",
  "patch-generated",
  "validating",
  "validated",
  "approved",
  "published",
  "failed",
  "rejected",
  "escalated",
];

const GITHUB_API = "https://api.github.com";

function store(pool: Pool): PostgresRemediationJobStore {
  return new PostgresRemediationJobStore(pool);
}

export interface RemediationJobFilters {
  state: RemediationState[];
  repository?: string;
  action?: string;
  search?: string;
  limit: number;
  offset: number;
}

export async function listRemediationJobs(filters: RemediationJobFilters): Promise<{ jobs: RemediationJob[]; total: number }> {
  const pool = requirePool();
  try {
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (filters.state.length > 0) {
      params.push(filters.state);
      conditions.push(`state = ANY($${params.length}::text[])`);
    }
    if (filters.repository) {
      params.push(filters.repository);
      conditions.push(`repository = $${params.length}`);
    }
    if (filters.action) {
      params.push(filters.action);
      conditions.push(`job->'plan'->>'action' = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search.replace(/[%_\\]/g, (match) => `\\${match}`)}%`);
      const p = `$${params.length}`;
      conditions.push(`(id ILIKE ${p} OR repository ILIKE ${p} OR finding_fingerprint ILIKE ${p})`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const totalResult = await pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM remediation_jobs ${where}`, params);
    const rows = await pool.query(
      `SELECT job FROM remediation_jobs ${where} ORDER BY updated_at DESC, id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, filters.limit, filters.offset]
    );
    return { total: Number(totalResult.rows[0]?.count ?? 0), jobs: rows.rows.map((row) => row.job as RemediationJob) };
  } catch (error) {
    throw asDatabaseError(error);
  }
}

export async function getRemediationJob(id: string): Promise<RemediationJob> {
  if (!/^[A-Za-z0-9._:-]{1,100}$/.test(id)) {
    throw new ForgeIQServiceError("INVALID_REQUEST", "Remediation job id has an invalid format.");
  }
  const pool = requirePool();
  try {
    const job = await store(pool).get(id);
    if (!job) throw new ForgeIQServiceError("NOT_FOUND", `Remediation job '${id}' was not found.`);
    return job;
  } catch (error) {
    if (error instanceof ForgeIQServiceError) throw error;
    throw asDatabaseError(error);
  }
}

function assertPublishable(job: RemediationJob): void {
  if (!job.patch || job.patch.files.length === 0) {
    throw new ForgeIQServiceError("VALIDATION_GATE_FAILED", "This remediation job has no patch to publish.");
  }
  if (!job.validation) {
    throw new ForgeIQServiceError("VALIDATION_GATE_FAILED", "This remediation job has no recorded validation report and cannot be approved.");
  }
  if (!job.validation.passed) {
    throw new ForgeIQServiceError("VALIDATION_GATE_FAILED", "Validation did not pass for this remediation job.");
  }
  if (job.review && !job.review.passed) {
    throw new ForgeIQServiceError("VALIDATION_GATE_FAILED", "Independent review did not pass for this remediation job.");
  }
  if (job.plan?.action === "escalate") {
    throw new ForgeIQServiceError("VALIDATION_GATE_FAILED", "This remediation is escalated and requires human handling outside the automated flow.");
  }
}

export async function approveRemediationJob(id: string, principal: Principal, note?: string): Promise<RemediationJob> {
  const pool = requirePool();
  try {
    const jobStore = store(pool);
    const job = await jobStore.get(id);
    if (!job) throw new ForgeIQServiceError("NOT_FOUND", `Remediation job '${id}' was not found.`);
    if (job.state === "published") {
      throw new ForgeIQServiceError("CONFLICT", "This remediation job is already published.");
    }
    if (!canTransition(job.state, "approved")) {
      throw new ForgeIQServiceError("STATE_TRANSITION_INVALID", `Cannot approve a job in state '${job.state}'.`, {
        details: { state: job.state },
      });
    }
    assertPublishable(job);
    const approved = transition(job, "approved", {
      actor: principal.id,
      note: note?.trim() ? note.trim().slice(0, 500) : `Approved by ${principal.displayName} (${principal.role})`,
    });
    await jobStore.save(approved);
    if (!approved.validation?.passed || (approved.review && !approved.review.passed)) {
      throw new ForgeIQServiceError("VALIDATION_GATE_FAILED", "This remediation job has not passed the validation gates.");
    }
    await recordAuditEvent({
      action: "remediation.approval.granted",
      resourceType: "remediation_job",
      resourceId: id,
      repository: job.repository,
      outcome: "success",
      principal,
      metadata: { previousState: job.state, findingFingerprint: job.findingFingerprint, note: note ?? null },
    });
    return approved;
  } catch (error) {
    if (error instanceof ForgeIQServiceError) throw error;
    throw asDatabaseError(error);
  }
}

export async function rejectRemediationJob(id: string, principal: Principal, reason: string): Promise<RemediationJob> {
  const trimmed = reason.trim();
  if (trimmed.length < 3) {
    throw new ForgeIQServiceError("INVALID_REQUEST", "A rejection reason of at least 3 characters is required.");
  }
  const pool = requirePool();
  try {
    const jobStore = store(pool);
    const job = await jobStore.get(id);
    if (!job) throw new ForgeIQServiceError("NOT_FOUND", `Remediation job '${id}' was not found.`);
    if (!canTransition(job.state, "rejected")) {
      throw new ForgeIQServiceError("STATE_TRANSITION_INVALID", `Cannot reject a job in state '${job.state}'.`, {
        details: { state: job.state },
      });
    }
    const rejected = transition(job, "rejected", { actor: principal.id, note: trimmed.slice(0, 500) });
    await jobStore.save(rejected);
    await recordAuditEvent({
      action: "remediation.approval.rejected",
      resourceType: "remediation_job",
      resourceId: id,
      repository: job.repository,
      outcome: "success",
      principal,
      metadata: { previousState: job.state, findingFingerprint: job.findingFingerprint, reason: trimmed.slice(0, 500) },
    });
    return rejected;
  } catch (error) {
    if (error instanceof ForgeIQServiceError) throw error;
    throw asDatabaseError(error);
  }
}

async function fetchBaseBranchHeadSha(owner: string, repository: string, branch: string, token: string): Promise<string> {
  const response = await fetch(`${GITHUB_API}/repos/${owner}/${repository}/git/ref/heads/${encodeURIComponent(branch)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "forgeiq-web",
    },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ForgeIQServiceError("GITHUB_API_ERROR", `GitHub rejected the base branch lookup (HTTP ${response.status}).`, {
      details: { status: response.status },
    });
  }
  const body = (await response.json()) as { object?: { sha?: unknown } };
  const sha = body.object?.sha;
  if (typeof sha !== "string" || sha.length === 0) {
    throw new ForgeIQServiceError("GITHUB_API_ERROR", "GitHub did not return a head commit for the base branch.");
  }
  return sha;
}

export interface PublishRemediationInput {
  draft: boolean;
  baseRef?: string;
}

/**
 * Publishes an approved remediation job as a fix PR through the existing
 * `publishRemediationJob` in `@forgeiq/remediation`. Enforces: approved state,
 * passed validation + independent review, base-commit freshness (stale patches
 * are rejected), duplicate-PR prevention, and a server-only GitHub token.
 */
export async function publishRemediationFix(
  id: string,
  principal: Principal,
  input: PublishRemediationInput
): Promise<RemediationJob> {
  const token = process.env.FORGEIQ_GITHUB_PUBLISH_TOKEN;
  if (!token) {
    throw new ForgeIQServiceError(
      "GITHUB_NOT_CONFIGURED",
      "Fix PR publication requires a server-side GitHub identifier token (FORGEIQ_GITHUB_PUBLISH_TOKEN)."
    );
  }
  const pool = requirePool();
  try {
    const jobStore = store(pool);
    const job = await jobStore.get(id);
    if (!job) throw new ForgeIQServiceError("NOT_FOUND", `Remediation job '${id}' was not found.`);
    if (job.state === "published" || job.publication) {
      throw new ForgeIQServiceError("CONFLICT", "This remediation job already has a published fix PR.", {
        details: { pullRequestUrl: job.publication?.pullRequestHtmlUrl ?? null },
      });
    }
    if (job.state !== "approved") {
      throw new ForgeIQServiceError("STATE_TRANSITION_INVALID", `Only approved jobs may be published (state is '${job.state}').`);
    }
    assertPublishable(job);

    const baseCommitSha = job.patch?.baseCommitSha ?? null;
    if (!baseCommitSha) {
      throw new ForgeIQServiceError("STALE_PATCH", "The patch is not bound to a base commit, so freshness cannot be verified.");
    }
    const [owner, repository] = job.repository.split("/");
    if (!owner || !repository) {
      throw new ForgeIQServiceError("INVALID_REQUEST", `Remediation repository '${job.repository}' is not owner/name form.`);
    }
    const baseRef = input.baseRef ?? process.env.FORGEIQ_REMEDIATION_BASE_REF ?? "main";
    const headSha = await fetchBaseBranchHeadSha(owner, repository, baseRef, token);
    if (headSha !== baseCommitSha) {
      await recordAuditEvent({
        action: "remediation.publish.stale",
        resourceType: "remediation_job",
        resourceId: id,
        repository: job.repository,
        outcome: "denied",
        principal,
        metadata: { baseRef, baseCommitSha, currentBaseSha: headSha },
      });
      throw new ForgeIQServiceError(
        "STALE_PATCH",
        "The base branch moved since this patch was generated. Regenerate remediation before publishing.",
        { details: { baseRef, baseCommitSha, currentBaseSha: headSha } }
      );
    }

    const audit = new PostgresRemediationAuditLog(pool);
    const result = await publishApprovedRemediationJob(job, {
      token,
      baseRef,
      draft: input.draft,
      actor: `${principal.id} (${principal.role})`,
      audit,
    });
    await jobStore.save(result.job);
    await recordAuditEvent({
      action: "remediation.publish.published",
      resourceType: "remediation_job",
      resourceId: id,
      repository: job.repository,
      outcome: "success",
      principal,
      metadata: {
        pullRequestNumber: result.publication.pullRequestNumber,
        pullRequestUrl: result.publication.pullRequestHtmlUrl,
        branch: result.publication.branch,
        commitSha: result.publication.commitSha,
        draft: input.draft,
      },
    });
    return result.job;
  } catch (error) {
    if (error instanceof ForgeIQServiceError) throw error;
    const name = (error as { name?: string } | null)?.name;
    if (name === "RemediationPublishError" || name === "RemediationStateError" || name === "GitHubFixPullRequestError") {
      throw new ForgeIQServiceError("GITHUB_API_ERROR", error instanceof Error ? error.message : "Fix PR publication failed.", {
        cause: error,
      });
    }
    throw asDatabaseError(error);
  }
}
