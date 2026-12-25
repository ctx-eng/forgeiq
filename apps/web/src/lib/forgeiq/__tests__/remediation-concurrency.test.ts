import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { Pool, PoolClient } from "pg";
import {
  PostgresRemediationJobStore,
  type RemediationJob,
  type RemediationState,
} from "@forgeiq/remediation";
import {
  approveRemediationJob as webApprove,
  rejectRemediationJob as webReject,
  publishRemediationFix as webPublish,
} from "@/lib/forgeiq/services/remediation";
import type { Principal } from "@/lib/forgeiq/auth";
import { ForgeIQServiceError } from "@/lib/forgeiq/errors";

const NOW = "2026-01-01T00:00:00Z";

const principal: Principal = {
  id: "operator-1",
  displayName: "Operator",
  role: "admin",
  authMode: "local-dev",
};

function baseJob(state: RemediationState): RemediationJob {
  return {
    id: "job-1",
    repository: "org/repo",
    findingFingerprint: "fp-1",
    state,
    history: [{ from: state, to: state, at: NOW, note: "fixture" }],
    createdAt: NOW,
    updatedAt: NOW,
    patch: {
      plan: { action: "dependency-bump", rationale: "fix", targetPaths: ["package.json"], requiresApproval: true, findingFingerprint: "fp-1" },
      files: [{ path: "package.json", content: "{}" }],
      generator: "deterministic:dependency-bump",
      baseCommitSha: "abc123",
      metadata: {}
    },
    validation: { passed: true, checks: [], ranAt: NOW },
    review: { passed: true, findings: [], ranAt: NOW },
  };
}

interface QueryResult {
  rows?: unknown[];
  rowCount?: number;
}

interface Handler {
  match: (sql: string, params: unknown[]) => boolean;
  result: QueryResult | ((sql: string, params: unknown[]) => QueryResult);
}

/**
 * Scripted pg client that simulates the remediation_jobs row. `get` always
 * returns the original (stale) job to model a stale read; `saveIfState`'s
 * conditional UPDATE only succeeds when params[3] (expected state) equals the
 * simulated current state, flipping the current state on success.
 *
 * If `publicationIntent` is provided, queries against
 * `forgeiq_publication_intents` return it so the idempotent-publish path can be
 * exercised without a real database.
 */
function scriptedClient(
  initialState: RemediationState,
  job: RemediationJob,
  options: {
    publicationIntent?: { state: string; pullRequestHtmlUrl: string | null };
    allowReservation?: boolean;
  } = {}
): PoolClient {
  let currentState = initialState;
  const allowReservation = options.allowReservation ?? true;
  const handlers: Handler[] = [
    {
      match: (sql) => sql.trimStart().toUpperCase().startsWith("SELECT JOB FROM REMEDIATION_JOBS WHERE ID"),
      result: { rows: [{ job }], rowCount: 1 }
    },
    {
      match: (sql) =>
        sql.trimStart().toUpperCase().startsWith("SELECT STATE, PULL_REQUEST_HTML_URL FROM FORGEIQ_PUBLICATION_INTENTS"),
      result: { rows: options.publicationIntent ? [options.publicationIntent] : [] }
    },
    {
      match: (sql) => sql.trimStart().toUpperCase().startsWith("UPDATE REMEDIATION_JOBS"),
      result: (_sql: string, params: unknown[]): QueryResult => {
        const expected = params[3];
        const applied = expected === currentState;
        if (applied) currentState = String(params[0]) as RemediationState;
        return { rowCount: applied ? 1 : 0 };
      }
    },
    {
      match: (sql) =>
        sql.trimStart().toUpperCase().startsWith("INSERT INTO FORGEIQ_PUBLICATION_INTENTS") ||
        sql.trimStart().toUpperCase().startsWith("UPDATE FORGEIQ_PUBLICATION_INTENTS"),
      result: { rowCount: allowReservation ? 1 : 0 }
    },
    { match: () => true, result: { rowCount: 1 } } // BEGIN / COMMIT / DDL / INSERT / ROLLBACK
  ];

  const client = {
    query: (sql: string, params?: unknown[]): Promise<QueryResult> => {
      const p = params ?? [];
      for (const h of handlers) {
        if (h.match(sql, p)) {
          const result = typeof h.result === "function" ? h.result(sql, p) : h.result;
          return Promise.resolve(result);
        }
      }
      return Promise.reject(new Error(`No mock handler for: ${sql}`));
    },
    release: () => Promise.resolve()
  } as unknown as PoolClient;
  return client;
}

function scriptedPool(client: PoolClient): Pool {
  return { connect: () => Promise.resolve(client) } as unknown as Pool;
}

function mockPoolLike(handlers: Record<string, QueryResult>): { query: (sql: string, params?: unknown[]) => Promise<QueryResult> } {
  return {
    query: (sql: string, _params?: unknown[]): Promise<QueryResult> => {
      const key = Object.keys(handlers).find((k) => sql.trimStart().toUpperCase().startsWith(k.trimStart().toUpperCase()));
      if (!key) return Promise.reject(new Error(`No mock handler for: ${sql}`));
      return Promise.resolve(handlers[key]!);
    }
  };
}

describe("PostgresRemediationJobStore.saveIfState (atomic conditional update)", () => {
  it("applies the update when the expected state matches (rowCount 1)", async () => {
    const job = baseJob("validated");
    const pool = mockPoolLike({
      "UPDATE REMEDIATION_JOBS": { rowCount: 1 }
    });
    const store = new PostgresRemediationJobStore(pool as never);
    const updated = { ...job, state: "approved" as RemediationState, updatedAt: NOW };
    const applied = await store.saveIfState("job-1", "validated", updated);
    expect(applied).toBe(true);
  });

  it("rejects the update when the state has changed (rowCount 0)", async () => {
    const job = baseJob("validated");
    const pool = mockPoolLike({
      "UPDATE REMEDIATION_JOBS": { rowCount: 0 }
    });
    const store = new PostgresRemediationJobStore(pool as never);
    const updated = { ...job, state: "approved" as RemediationState, updatedAt: NOW };
    const applied = await store.saveIfState("job-1", "patch-generated", updated);
    expect(applied).toBe(false);
  });
});

describe("web remediation atomic transitions", () => {
  it("approves a job and applies the conditional transition", async () => {
    const job = baseJob("validated");
    const client = scriptedClient("validated", job);
    const result = await webApprove("job-1", principal, "looks good", scriptedPool(client));
    expect(result.state).toBe("approved");
  });

  it("two simultaneous approvals: exactly one succeeds, the other conflicts", async () => {
    const job = baseJob("validated");
    const client = scriptedClient("validated", job);
    const pool = scriptedPool(client);

    const first = await webApprove("job-1", principal, "first", pool);
    expect(first.state).toBe("approved");

    await expect(webApprove("job-1", principal, "second", pool)).rejects.toMatchObject({
      code: "CONFLICT"
    });
  });

  it("approval versus rejection: exactly one succeeds, the other conflicts", async () => {
    const job = baseJob("validated");
    const client = scriptedClient("validated", job);
    const pool = scriptedPool(client);

    const approved = await webApprove("job-1", principal, "approve", pool);
    expect(approved.state).toBe("approved");

    await expect(webReject("job-1", principal, "changed my mind", pool)).rejects.toMatchObject({
      code: "CONFLICT"
    });
  });

  it("repeated approval of an already-approved job is rejected", async () => {
    const job = baseJob("approved");
    const client = scriptedClient("approved", job);
    const pool = scriptedPool(client);

    await expect(webApprove("job-1", principal, "again", pool)).rejects.toMatchObject({
      code: "STATE_TRANSITION_INVALID"
    });
  });

  it("rejection of a job in a non-transitionable state fails validation", async () => {
    const job = baseJob("published");
    const client = scriptedClient("published", job);
    const pool = scriptedPool(client);

    await expect(webReject("job-1", principal, "nope", pool)).rejects.toMatchObject({
      code: "STATE_TRANSITION_INVALID"
    });
  });
});

describe("web remediation duplicate publication", () => {
  const ORIGINAL_TOKEN = process.env.FORGEIQ_GITHUB_PUBLISH_TOKEN;
  beforeAll(() => {
    process.env.FORGEIQ_GITHUB_PUBLISH_TOKEN = "dummy-token";
  });
  afterAll(() => {
    if (ORIGINAL_TOKEN === undefined) delete process.env.FORGEIQ_GITHUB_PUBLISH_TOKEN;
    else process.env.FORGEIQ_GITHUB_PUBLISH_TOKEN = ORIGINAL_TOKEN;
  });

  it("refuses to publish a job that is already published", async () => {
    const job = baseJob("published");
    job.publication = {
      branch: "forgeiq/fix-fp1",
      commitSha: "def456",
      baseSha: "abc123",
      pullRequestNumber: 7,
      pullRequestUrl: "https://github.com/org/repo/pull/7",
      pullRequestHtmlUrl: "https://github.com/org/repo/pull/7",
      publishedAt: NOW
    };
    const client = scriptedClient("published", job);
    const pool = scriptedPool(client);

    await expect(webPublish("job-1", principal, { draft: true }, pool)).rejects.toMatchObject({
      code: "CONFLICT",
      details: { pullRequestUrl: "https://github.com/org/repo/pull/7" }
    });
  });

  it("refuses to publish a job that is not approved", async () => {
    const job = baseJob("validated");
    const client = scriptedClient("validated", job);
    const pool = scriptedPool(client);

    await expect(webPublish("job-1", principal, { draft: true }, pool)).rejects.toMatchObject({
      code: "STATE_TRANSITION_INVALID"
    });
  });

  it("returns an already-published publication without calling GitHub (idempotent replay)", async () => {
    const job = baseJob("published");
    job.publication = {
      branch: "forgeiq/fix-fp1",
      commitSha: "def456",
      baseSha: "abc123",
      pullRequestNumber: 7,
      pullRequestUrl: "https://github.com/org/repo/pull/7",
      pullRequestHtmlUrl: "https://github.com/org/repo/pull/7",
      publishedAt: NOW
    };
    const client = scriptedClient("published", job, {
      publicationIntent: { state: "published", pullRequestHtmlUrl: "https://github.com/org/repo/pull/7" }
    });
    const pool = scriptedPool(client);

    const result = await webPublish("job-1", principal, { draft: true }, pool);
    expect(result.state).toBe("published");
    expect(result.publication?.pullRequestNumber).toBe(7);
  });

  it("conflicts when a publication is already in progress (reserved intent)", async () => {
    const job = baseJob("approved");
    const client = scriptedClient("approved", job, {
      publicationIntent: { state: "reserved", pullRequestHtmlUrl: null },
      allowReservation: false
    });
    const pool = scriptedPool(client);

    await expect(webPublish("job-1", principal, { draft: true }, pool)).rejects.toMatchObject({
      code: "CONFLICT"
    });
  });

  it("stale remediation state: conditional update fails when the state changed", async () => {
    const job = baseJob("validated");
    const client = scriptedClient("validated", job);
    const pool = scriptedPool(client);

    await webApprove("job-1", principal, "first", pool);
    await expect(webApprove("job-1", principal, "stale", pool)).rejects.toMatchObject({
      code: "CONFLICT"
    });
  });
});

describe("ForgeIQServiceError", () => {
  it("is thrown as a typed error", () => {
    const err = new ForgeIQServiceError("CONFLICT", "conflict", { details: { state: "approved" } });
    expect(err.code).toBe("CONFLICT");
    expect(err.status).toBe(409);
    expect(err.details?.state).toBe("approved");
  });
});
