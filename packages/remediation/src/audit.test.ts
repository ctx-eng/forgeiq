import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { InMemorySecurityFindingsStore, type SecurityFinding } from "@forgeiq/security";
import { InMemoryRemediationAuditLog, JsonlRemediationAuditLog } from "./audit.js";
import { InMemoryRemediationJobStore } from "./job-store.js";
import { runRemediationSweep } from "./sweep.js";

const NOW = new Date("2024-01-01T00:00:00.000Z");

function depFinding(fingerprint: string, packageName = "lodash"): SecurityFinding {
  return {
    id: fingerprint,
    fingerprint,
    repository: "o/r",
    commitSha: null,
    category: "dependency",
    source: { provider: "github:dependabot", alertId: "1" },
    severity: "high",
    confidence: 1,
    title: "Vulnerable dep",
    description: "x",
    location: { path: "package.json" },
    evidence: { fixedVersion: "9.9.9", references: [] },
    status: "open",
    payload: { dependency: { package: { name: packageName } } },
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString()
  };
}

test("in-memory audit log records and filters events", async () => {
  const log = new InMemoryRemediationAuditLog();
  await log.record({ repository: "o/r", action: "sweep.validated", actor: "test", findingFingerprint: "fp1" });
  await log.record({ repository: "o/r", action: "sweep.failed", actor: "test", findingFingerprint: "fp2" });
  await log.record({ repository: "o/other", action: "sweep.validated", actor: "test" });
  assert.equal((await log.list()).length, 3);
  assert.equal((await log.list({ repository: "o/r" })).length, 2);
  assert.equal((await log.list({ findingFingerprint: "fp2" }))[0]?.action, "sweep.failed");
  assert.ok((await log.list({ repository: "o/r" }))[0]?.id);
  assert.ok((await log.list({ repository: "o/r" }))[0]?.at);
});

test("jsonl audit log persists events across instances", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "forgeiq-audit-"));
  try {
    const file = path.join(dir, "audit.jsonl");
    const log = new JsonlRemediationAuditLog(file);
    await log.record({ repository: "o/r", jobId: "j1", action: "publish.published", actor: "forgeiq-cli", detail: { pr: 1 } });
    const reopened = new JsonlRemediationAuditLog(file);
    const events = await reopened.list({ jobId: "j1" });
    assert.equal(events.length, 1);
    assert.equal(events[0]?.action, "publish.published");
    assert.equal(events[0]?.detail?.pr, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("sweep records audit events for each outcome", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "forgeiq-sweep-"));
  try {
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "demo", dependencies: { lodash: "4.17.20" } }));
    const findingsStore = new InMemorySecurityFindingsStore();
    const finding = depFinding("fp-audit");
    await findingsStore.upsert(finding);
    const audit = new InMemoryRemediationAuditLog();
    const sweep = await runRemediationSweep({
      repository: "o/r",
      checkoutDir: dir,
      findingsStore,
      jobStore: new InMemoryRemediationJobStore(),
      audit
    });
    assert.equal(sweep.results[0]?.outcome, "validated");
    const events = await audit.list({ repository: "o/r" });
    assert.equal(events.length, 1);
    assert.equal(events[0]?.action, "sweep.validated");
    assert.equal(events[0]?.findingFingerprint, "fp-audit");
    assert.equal(events[0]?.actor, "forgeiq-remediate");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("sweep dead-letters findings after maxAttempts failures", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "forgeiq-dlq-"));
  try {
    // Manifest lacks the vulnerable package → generator fails every time.
    await writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "demo", dependencies: { other: "1.0.0" } }));
    const findingsStore = new InMemorySecurityFindingsStore();
    await findingsStore.upsert(depFinding("fp-dlq", "missing-pkg"));
    const jobStore = new InMemoryRemediationJobStore();
    const audit = new InMemoryRemediationAuditLog();

    for (let i = 0; i < 3; i += 1) {
      const sweep = await runRemediationSweep({
        repository: "o/r",
        checkoutDir: dir,
        findingsStore,
        jobStore,
        audit,
        maxAttempts: 3
      });
      assert.equal(sweep.results[0]?.outcome, "failed");
    }
    // Fourth sweep: dead-lettered, no new pipeline run.
    const sweep = await runRemediationSweep({
      repository: "o/r",
      checkoutDir: dir,
      findingsStore,
      jobStore,
      audit,
      maxAttempts: 3
    });
    assert.equal(sweep.results.length, 0);
    assert.equal(sweep.deadLettered, 1);
    const dlq = await audit.list({ findingFingerprint: "fp-dlq" });
    assert.ok(dlq.some((e) => e.action === "sweep.dead-letter"));
    // Job history preserved the failure attempts across sweeps.
    const job = await jobStore.findByFinding("fp-dlq");
    assert.equal(job?.history.filter((t) => t.to === "failed").length, 3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("targeted --finding rerun bypasses dead-letter", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "forgeiq-dlq2-"));
  try {
    await writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "demo", dependencies: { other: "1.0.0" } }));
    const findingsStore = new InMemorySecurityFindingsStore();
    await findingsStore.upsert(depFinding("fp-dlq2", "missing-pkg"));
    const jobStore = new InMemoryRemediationJobStore();
    for (let i = 0; i < 3; i += 1) {
      await runRemediationSweep({ repository: "o/r", checkoutDir: dir, findingsStore, jobStore, maxAttempts: 1 });
    }
    // maxAttempts=1 dead-letters after the first failure; targeted rerun still works.
    const sweep = await runRemediationSweep({
      repository: "o/r",
      checkoutDir: dir,
      findingsStore,
      jobStore,
      findingFingerprint: "fp-dlq2",
      maxAttempts: 1
    });
    assert.equal(sweep.results.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
