import test from "node:test";
import assert from "node:assert/strict";
import type { GitHubPullRequestReviewJob } from "./worker.js";
import {
  GitHubReviewQueueError,
  PostgresGitHubReviewQueue,
  type PgConnectionLike,
  type PgPoolLike,
  type PgQueryResult
} from "./queue.js";

type QueryCall = { sql: string; values: unknown[] };

class FakePool implements PgPoolLike {
  readonly calls: QueryCall[] = [];
  released = 0;

  constructor(
    private readonly respond: (sql: string, values: unknown[]) => PgQueryResult<Record<string, unknown>>
  ) {}

  async connect(): Promise<PgConnectionLike> {
    return {
      query: async <Row extends Record<string, unknown>>(sql: string, values: unknown[] = []) => {
        this.calls.push({ sql, values });
        return this.respond(sql, values) as PgQueryResult<Row>;
      },
      release: () => {
        this.released += 1;
      }
    };
  }
}

function job(): GitHubPullRequestReviewJob {
  return {
    schemaVersion: "forgeiq.github.pr-review-job.v1",
    deliveryId: "delivery-123",
    acceptedAt: "2026-12-11T00:00:00.000Z",
    event: {
      event: "pull_request",
      action: "opened",
      deliveryId: "delivery-123",
      installationId: 42,
      repository: {
        owner: "acme",
        name: "sample",
        fullName: "acme/sample",
        htmlUrl: "https://github.com/acme/sample"
      },
      pullRequest: {
        number: 8,
        title: "Add a queue adapter",
        htmlUrl: "https://github.com/acme/sample/pull/8",
        baseSha: "base-sha",
        headSha: "head-sha",
        draft: false,
        author: "developer"
      }
    }
  };
}

function rows<Row extends Record<string, unknown>>(items: Row[] = []): PgQueryResult<Row> {
  return { rows: items, rowCount: items.length };
}

test("enqueues inbox and job atomically and strips unexpected runtime fields", async () => {
  const pool = new FakePool((sql) => {
    if (sql.includes("INSERT INTO forgeiq_github_webhook_deliveries")) {
      return rows([{ delivery_id: "delivery-123" }]);
    }
    if (sql.includes("INSERT INTO forgeiq_github_review_jobs")) return rows([{ id: 1 }]);
    return rows();
  });
  const queue = new PostgresGitHubReviewQueue(pool);
  const unsafe = { ...job(), token: "must-not-be-persisted" } as GitHubPullRequestReviewJob;

  const result = await queue.enqueue(unsafe);

  assert.deepEqual(result, { accepted: true });
  assert.equal(pool.calls[0]?.sql, "BEGIN");
  const insertInbox = pool.calls.find((call) => call.sql.includes("INSERT INTO forgeiq_github_webhook_deliveries"));
  assert.ok(insertInbox);
  assert.match(insertInbox.sql, /ON CONFLICT \(delivery_id\) DO NOTHING/);
  const insertJob = pool.calls.find((call) => call.sql.includes("INSERT INTO forgeiq_github_review_jobs"));
  assert.ok(insertJob);
  assert.equal(String(insertJob.values[1]).includes("must-not-be-persisted"), false);
  assert.equal(pool.calls.at(-1)?.sql, "COMMIT");
  assert.equal(pool.released, 1);
});

test("records worker heartbeats and returns aggregate queue health without payload data", async () => {
  const pool = new FakePool((sql) => {
    if (sql.includes("SELECT 1")) return rows([{ "?column?": 1 }]);
    if (sql.includes("INSERT INTO forgeiq_github_review_workers")) return rows();
    if (sql.includes("oldest_queued_age_seconds")) {
      return rows([{
        queued: "3",
        leased: "2",
        expired_leases: "1",
        dead_letters: "4",
        oldest_queued_age_seconds: "75.5",
        active_workers: "2"
      }]);
    }
    return rows();
  });
  const queue = new PostgresGitHubReviewQueue(pool);

  await queue.checkHealth();
  await queue.heartbeatWorker("worker-1");
  assert.deepEqual(await queue.getOperationalSnapshot(), {
    queued: 3,
    leased: 2,
    expiredLeases: 1,
    deadLetters: 4,
    oldestQueuedAgeSeconds: 75.5,
    activeWorkers: 2,
    eventCounts: []
  });
  assert.match(pool.calls.find((call) => call.sql.includes("INSERT INTO forgeiq_github_review_workers"))?.sql ?? "", /ON CONFLICT \(worker_id\)/);
  assert.equal(pool.calls.some((call) => /payload|SELECT \*/i.test(call.sql)), false);
});

test("persists only allowlisted aggregate observation labels", async () => {
  const pool = new FakePool(() => rows());
  const queue = new PostgresGitHubReviewQueue(pool);
  await queue.recordObservation("review_outcome", "published_freshness_unknown");
  const call = pool.calls.find((item) => item.sql.includes("forgeiq_github_review_observations"));
  assert.ok(call);
  assert.deepEqual(call.values, ["review_outcome", "published_freshness_unknown", 1]);
  await assert.rejects(queue.recordObservation("review_outcome", "token=secret"), GitHubReviewQueueError);
});

test("returns duplicate without inserting a second job when the inbox already has the delivery", async () => {
  const inbox = new Set<string>();
  const pool = new FakePool((sql, values) => {
    if (sql.includes("INSERT INTO forgeiq_github_webhook_deliveries")) {
      assert.match(sql, /ON CONFLICT \(delivery_id\) DO NOTHING/);
      const deliveryId = String(values[0]);
      if (inbox.has(deliveryId)) return rows();
      inbox.add(deliveryId);
      return rows([{ delivery_id: deliveryId }]);
    }
    if (sql.includes("INSERT INTO forgeiq_github_review_jobs")) return rows([{ id: 1 }]);
    return rows();
  });
  const queue = new PostgresGitHubReviewQueue(pool);

  assert.deepEqual(await queue.enqueue(job()), { accepted: true });
  assert.deepEqual(await queue.enqueue(job()), { accepted: false });
  assert.equal(
    pool.calls.filter((call) => call.sql.includes("INSERT INTO forgeiq_github_review_jobs")).length,
    1
  );
  assert.equal(pool.calls.at(-1)?.sql, "COMMIT");
});

test("rolls back inbox insertion if queue insertion fails", async () => {
  const pool = new FakePool((sql) => {
    if (sql.includes("INSERT INTO forgeiq_github_webhook_deliveries")) return rows([{ delivery_id: "delivery-123" }]);
    if (sql.includes("INSERT INTO forgeiq_github_review_jobs")) throw new Error("database unavailable");
    return rows();
  });

  await assert.rejects(new PostgresGitHubReviewQueue(pool).enqueue(job()), /database unavailable/);
  assert.equal(pool.calls.at(-1)?.sql, "ROLLBACK");
  assert.equal(pool.released, 1);
});

test("claims one job with SKIP LOCKED, increments attempts and returns a fenced payload", async () => {
  let attempts = 2;
  const pool = new FakePool((sql, values) => {
    if (sql.includes("SELECT id, delivery_id, payload, attempts")) {
      assert.match(sql, /state = 'queued' AND available_at <= clock_timestamp\(\) AND attempts < \$1/);
      assert.match(sql, /state = 'leased' AND locked_until <= clock_timestamp\(\) AND attempts < \$1/);
      assert.match(sql, /FOR UPDATE SKIP LOCKED/);
      assert.equal(values[0], 5);
      return rows([{
        id: "17",
        delivery_id: "delivery-123",
        payload: job(),
        attempts
      }]);
    }
    if (sql.includes("SET state = 'leased'")) {
      assert.match(sql, /attempts = attempts \+ 1/);
      assert.match(sql, /locked_until = clock_timestamp\(\) \+ \(\$3 \* INTERVAL '1 millisecond'\)/);
      assert.match(sql, /fencing_token = \$4/);
      assert.equal(values[0], "17");
      assert.equal(values[1], "worker-1");
      assert.equal(values[2], 60_000);
      attempts += 1;
      return rows([{
        id: "17",
        delivery_id: "delivery-123",
        payload: job(),
        attempts,
        locked_until: new Date("2026-12-11T00:02:00.000Z"),
        fencing_token: values[3]
      }]);
    }
    return rows();
  });

  const claim = await new PostgresGitHubReviewQueue(pool).claim("worker-1", { leaseMs: 60_000 });

  assert.ok(claim);
  assert.equal(claim.id, "17");
  assert.equal(claim.attempts, 3);
  assert.equal(claim.job.event.pullRequest.headSha, "head-sha");
  const lease = pool.calls.find((call) => call.sql.includes("SET state = 'leased'"));
  assert.ok(lease);
  assert.equal(claim.fencingToken, String(lease.values[3]));
  const deadLetterSweep = pool.calls.find((call) => call.sql.includes("LEASE_EXHAUSTED"));
  assert.ok(deadLetterSweep);
  assert.match(deadLetterSweep.sql, /locked_until <= clock_timestamp\(\)/);
  assert.equal(pool.calls.at(-1)?.sql, "COMMIT");
});

test("does not claim when no jobs are available", async () => {
  const pool = new FakePool(() => rows());
  const claim = await new PostgresGitHubReviewQueue(pool).claim("worker-1");

  assert.equal(claim, null);
  assert.equal(pool.calls.at(-1)?.sql, "COMMIT");
});

test("acknowledges only an unexpired lease owned by the caller and fenced to the claim", async () => {
  const pool = new FakePool((sql) => sql.includes("SET state = 'completed'") ? rows([{ id: "17" }]) : rows());
  const acked = await new PostgresGitHubReviewQueue(pool).ack("17", "worker-1", "claim-token-1");

  assert.equal(acked, true);
  const update = pool.calls[0];
  assert.ok(update);
  assert.match(update.sql, /locked_by = \$2/);
  assert.match(update.sql, /fencing_token = \$3/);
  assert.match(update.sql, /locked_until > clock_timestamp\(\)/);
  assert.deepEqual(update.values, ["17", "worker-1", "claim-token-1"]);
});

test("retries within the attempt limit and dead-letters exhausted jobs using codes only", async () => {
  let attempts = 4;
  const persistedCodes: string[] = [];
  const pool = new FakePool((sql, values) => {
    if (!sql.includes("RETURNING state")) return rows();
    assert.match(sql, /CASE WHEN attempts >= \$4 THEN 'dead_letter' ELSE 'queued' END/);
    assert.match(sql, /available_at = CASE WHEN attempts >= \$4 THEN available_at/);
    assert.match(sql, /clock_timestamp\(\) \+ \(\$5 \* INTERVAL '1 millisecond'\)/);
    assert.match(sql, /locked_by = \$2/);
    assert.match(sql, /fencing_token = \$3/);
    assert.match(sql, /locked_until > clock_timestamp\(\)/);
    assert.deepEqual(values.slice(0, 3), ["17", "worker-1", "claim-token-1"]);
    const maxAttempts = Number(values[3]);
    assert.equal(values[4], 10_000);
    persistedCodes.push(String(values[5]));
    return rows([{ state: attempts >= maxAttempts ? "dead_letter" : "queued" }]);
  });
  const queue = new PostgresGitHubReviewQueue(pool);

  assert.equal(await queue.retry("17", "worker-1", "claim-token-1", "GITHUB_RATE_LIMIT", { maxAttempts: 5, delayMs: 10_000 }), "queued");
  attempts = 5;
  assert.equal(await queue.retry("17", "worker-1", "claim-token-1", "HTTP_5XX", { maxAttempts: 5, delayMs: 10_000 }), "dead_letter");
  assert.deepEqual(persistedCodes, ["GITHUB_RATE_LIMIT", "HTTP_5XX"]);
  await assert.rejects(queue.retry("17", "worker-1", "claim-token-1", "secret token=abc"), GitHubReviewQueueError);
  await assert.rejects(queue.retry("17", "worker-1", "claim-token-1", "TOKEN_ABC123"), GitHubReviewQueueError);
  await assert.rejects(queue.retry("17", "worker-1", "claim-token-1", "SOMETHING_FAILED"), GitHubReviewQueueError);
});

test("serializes a pull-request head with a session advisory lock and always releases it", async () => {
  const pool = new FakePool((sql) => sql.includes("pg_advisory_unlock") ? rows([{ pg_advisory_unlock: true }]) : rows([]));
  const queue = new PostgresGitHubReviewQueue(pool);

  const result = await queue.withReviewHeadLock(job(), async () => "done");

  assert.equal(result, "done");
  const lock = pool.calls.find((call) => call.sql.includes("pg_advisory_lock"));
  assert.ok(lock);
  assert.match(lock.sql, /hashtextextended\(\$1, 0\)/);
  assert.match(lock.values[0] as string, /^acme\/sample#8@head-sha$/);
  assert.ok(pool.calls.some((call) => call.sql.includes("pg_advisory_unlock")));
});

test("releases the advisory lock when processing fails", async () => {
  const pool = new FakePool((sql) => sql.includes("pg_advisory_unlock") ? rows([{ pg_advisory_unlock: true }]) : rows([]));
  const queue = new PostgresGitHubReviewQueue(pool);

  await assert.rejects(
    queue.withReviewHeadLock(job(), async () => {
      throw new Error("processing failed");
    }),
    /processing failed/
  );
  assert.ok(pool.calls.some((call) => call.sql.includes("pg_advisory_unlock")));
  assert.equal(pool.released, 1);
});

test("heartbeats active leases and rejects invalid configuration", async () => {
  const pool = new FakePool((sql) => sql.includes("SET locked_until") ? rows([{ id: "17" }]) : rows());
  const queue = new PostgresGitHubReviewQueue(pool);

  assert.equal(await queue.heartbeat("17", "worker-1", "claim-token-1", 60_000), true);
  await assert.rejects(queue.heartbeat("17", "worker-1", "", 60_000), /fencing token/);
  await assert.rejects(queue.claim("bad worker id"), /workerId/);
  await assert.rejects(queue.claim("worker-1", { leaseMs: 100 }), /leaseMs/);
  await assert.rejects(queue.listDeadLetters(101), /limit/);
});

test("lists dead letters and allows an explicit replay", async () => {
  const pool = new FakePool((sql) => {
    if (sql.includes("WHERE state = 'dead_letter'")) {
      return rows([{
        id: "17",
        delivery_id: "delivery-123",
        payload: job(),
        attempts: 5,
        last_error_code: "HTTP_5XX",
        dead_lettered_at: new Date("2026-12-11T00:00:00.000Z")
      }]);
    }
    if (sql.includes("attempts = 0")) return rows([{ id: "17" }]);
    return rows();
  });
  const queue = new PostgresGitHubReviewQueue(pool);

  const deadLetters = await queue.listDeadLetters();
  assert.equal(deadLetters[0]?.failureCode, "HTTP_5XX");
  assert.equal(deadLetters[0]?.job?.deliveryId, "delivery-123");
  assert.equal(deadLetters[0]?.invalidPayload, undefined);
  assert.equal(await queue.requeueDeadLetter("17"), true);
});

test("retention dry run reports eligible rows without mutating anything", async () => {
  const pool = new FakePool((sql) => {
    if (sql.includes("AS completed_jobs")) {
      return rows([{ completed_jobs: "7", dead_letter_jobs: "3", deliveries: "2" }]);
    }
    return rows();
  });
  const report = await new PostgresGitHubReviewQueue(pool).runRetention({ operator: "ops-1" });

  assert.equal(report.dryRun, true);
  assert.equal(report.operator, "ops-1");
  assert.deepEqual(report.eligible, { completedJobs: 7, deadLetterJobs: 3, deliveries: 2 });
  assert.deepEqual(report.deleted, { completedJobs: 0, deadLetterJobs: 0, deliveries: 0 });
  assert.equal(report.batches, 0);
  assert.equal(pool.calls.some((call) => call.sql === "BEGIN" || /DELETE FROM/.test(call.sql)), false);
});

test("retention deletes expired rows in safe order with archive hook and metrics", async () => {
  let completedSelects = 0;
  let deadLetterSelects = 0;
  let deliverySelects = 0;
  const archived: string[] = [];
  const pool = new FakePool((sql, values) => {
    if (sql.includes("AS completed_jobs")) {
      return rows([{ completed_jobs: "2", dead_letter_jobs: "1", deliveries: "1" }]);
    }
    if (sql.includes("state = 'completed'") && sql.includes("SELECT id, delivery_id, payload")) {
      completedSelects += 1;
      return completedSelects === 1
        ? rows([
            { id: "11", delivery_id: "d-old-1", payload: job(), completed_at: new Date() },
            { id: "12", delivery_id: "d-old-2", payload: job(), completed_at: new Date() }
          ])
        : rows();
    }
    if (sql.includes("state = 'dead_letter'") && sql.includes("SELECT id, delivery_id, payload")) {
      deadLetterSelects += 1;
      return deadLetterSelects === 1
        ? rows([{ id: "21", delivery_id: "d-dead", payload: job(), dead_lettered_at: new Date(), last_error_code: "HTTP_5XX" }])
        : rows();
    }
    if (sql.includes("FROM forgeiq_github_webhook_deliveries d") && sql.includes("SELECT d.delivery_id")) {
      deliverySelects += 1;
      return deliverySelects === 1
        ? rows([{ delivery_id: "d-orphan", received_at: new Date() }])
        : rows();
    }
    if (sql.includes("DELETE FROM")) {
      return { rows: [], rowCount: Array.isArray(values[0]) ? values[0].length : 0 };
    }
    return rows();
  });
  const queue = new PostgresGitHubReviewQueue(pool);
  const report = await queue.runRetention({
    dryRun: false,
    operator: "ops-1",
    batchSize: 500,
    archive: async (batch) => { archived.push(batch.category); }
  });

  assert.equal(report.dryRun, false);
  assert.deepEqual(report.deleted, { completedJobs: 2, deadLetterJobs: 1, deliveries: 1 });
  assert.equal(report.batches, 2);
  assert.equal(report.truncated, false);
  assert.deepEqual(archived.slice(0, 3), ["completed_jobs", "dead_letter_jobs", "deliveries"]);

  const sqlSequence = pool.calls.map((call) => call.sql);
  const firstJobDelete = sqlSequence.findIndex((sql) => sql.includes("DELETE FROM forgeiq_github_review_jobs"));
  const deliverySelect = sqlSequence.findIndex((sql) => sql.includes("SELECT d.delivery_id"));
  assert.ok(firstJobDelete >= 0 && deliverySelect > firstJobDelete);
  assert.ok(pool.calls.some((call) => call.sql.includes("forgeiq_github_review_observations") && call.values.includes("retention_rows_deleted")));
});

test("retention preserves the dedup window and never targets active states", async () => {
  const pool = new FakePool((sql) => {
    if (sql.includes("AS completed_jobs")) return rows([{ completed_jobs: "0", dead_letter_jobs: "0", deliveries: "0" }]);
    return rows();
  });
  await new PostgresGitHubReviewQueue(pool).runRetention({ dryRun: false, deliveryRetentionDays: 45 });

  const selects = pool.calls.filter((call) => call.sql.includes("SELECT"));
  for (const call of selects) {
    assert.doesNotMatch(call.sql, /state = '(queued|leased)'/);
    assert.match(call.sql, /INTERVAL '1 day'/);
  }
  const deliverySelect = pool.calls.find((call) => call.sql.includes("SELECT d.delivery_id"));
  assert.ok(deliverySelect);
  assert.deepEqual(deliverySelect.values, [45, 1000]);
});

test("retention rolls back a batch when the archive hook fails", async () => {
  const pool = new FakePool((sql) => {
    if (sql.includes("AS completed_jobs")) return rows([{ completed_jobs: "1", dead_letter_jobs: "0", deliveries: "0" }]);
    if (sql.includes("SELECT id, delivery_id, payload")) {
      return rows([{ id: "11", delivery_id: "d-old", payload: job(), completed_at: new Date() }]);
    }
    return rows();
  });
  const queue = new PostgresGitHubReviewQueue(pool);

  await assert.rejects(
    queue.runRetention({
      dryRun: false,
      archive: async () => { throw new Error("archive backend unavailable"); }
    }),
    /archive backend unavailable/
  );
  assert.equal(pool.calls.at(-1)?.sql, "ROLLBACK");
});

test("retention rejects invalid options and operator identity", async () => {
  const pool = new FakePool(() => rows());
  const queue = new PostgresGitHubReviewQueue(pool);
  await assert.rejects(queue.runRetention({ completedJobRetentionDays: 0 }), /retention days/);
  await assert.rejects(queue.runRetention({ batchSize: 20_000 }), /batch limit/);
  await assert.rejects(queue.runRetention({ operator: "bad operator!" }), /workerId/);
});
