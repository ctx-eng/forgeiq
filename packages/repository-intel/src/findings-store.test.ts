import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  JsonlFindingsStore,
  type FindingsStore,
  type StoredFinding,
  type FindingStatus,
} from "./findings-store.js";

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

function makeFinding(overrides: Partial<{
  fingerprint: string;
  policyId: string;
  ruleType: string;
  severity: string;
  status: FindingStatus;
  evidence: string;
  path: string;
}> = {}): Omit<StoredFinding, "lastSeen" | "createdAt"> {
  return {
    id: `finding_${overrides.fingerprint ?? "fp-1"}`,
    fingerprint: overrides.fingerprint ?? "fp-1",
    policyId: overrides.policyId ?? "policy-1",
    ruleType: overrides.ruleType ?? "forbidden-file-import",
    severity: overrides.severity ?? "high",
    status: overrides.status ?? "open",
    evidence: overrides.evidence ?? "src/a.ts->src/b.ts",
    path: overrides.path ?? "src/a.ts",
  };
}

// ---------------------------------------------------------------------------
// JSONL store tests
// ---------------------------------------------------------------------------

test("jsonl store insert and find by fingerprint", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "forgeiq-findings-"));
  const file = path.join(dir, "findings.jsonl");
  const store = new JsonlFindingsStore(file);
  try {
    const finding = await store.insert(makeFinding());
    assert.equal(finding.fingerprint, "fp-1");
    assert.equal(finding.status, "open");
    assert.ok(finding.createdAt > 0);
    assert.ok(finding.lastSeen > 0);

    const found = await store.findByFingerprint("fp-1");
    assert.ok(found);
    assert.equal(found!.fingerprint, "fp-1");
    assert.equal(found!.status, "open");

    const missing = await store.findByFingerprint("fp-nonexistent");
    assert.equal(missing, null);
  } finally {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("jsonl store find by policy and status", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "forgeiq-findings-"));
  const file = path.join(dir, "findings.jsonl");
  const store = new JsonlFindingsStore(file);
  try {
    await store.insert(makeFinding({ fingerprint: "fp-1", policyId: "policy-a", status: "open" }));
    await store.insert(makeFinding({ fingerprint: "fp-2", policyId: "policy-a", status: "fixed" }));
    await store.insert(makeFinding({ fingerprint: "fp-3", policyId: "policy-b", status: "open" }));

    const openByPolicy = await store.findByPolicyAndStatus("policy-a", "open");
    assert.equal(openByPolicy.length, 1);
    assert.equal(openByPolicy[0]!.fingerprint, "fp-1");

    const fixedByPolicy = await store.findByPolicyAndStatus("policy-a", "fixed");
    assert.equal(fixedByPolicy.length, 1);
    assert.equal(fixedByPolicy[0]!.fingerprint, "fp-2");

    const openByPolicyB = await store.findByPolicyAndStatus("policy-b", "open");
    assert.equal(openByPolicyB.length, 1);
    assert.equal(openByPolicyB[0]!.fingerprint, "fp-3");

    const none = await store.findByPolicyAndStatus("policy-a", "regressed");
    assert.equal(none.length, 0);
  } finally {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("jsonl store update status transitions", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "forgeiq-findings-"));
  const file = path.join(dir, "findings.jsonl");
  const store = new JsonlFindingsStore(file);
  try {
    await store.insert(makeFinding({ fingerprint: "fp-1", status: "open" }));

    // open → fixed
    await store.updateStatus("fp-1", { status: "fixed", actor: "alice", resolvedAt: Date.now() });
    const fixed = await store.findByFingerprint("fp-1");
    assert.ok(fixed);
    assert.equal(fixed!.status, "fixed");
    assert.equal(fixed!.actor, "alice");
    assert.ok(fixed!.resolvedAt);

    // fixed → regressed (regression)
    await store.updateStatus("fp-1", { status: "regressed", actor: "bob" });
    const regressed = await store.findByFingerprint("fp-1");
    assert.ok(regressed);
    assert.equal(regressed!.status, "regressed");
    assert.equal(regressed!.actor, "bob");

    // regressed → accepted-risk
    await store.updateStatus("fp-1", { status: "accepted-risk", actor: "carol" });
    const accepted = await store.findByFingerprint("fp-1");
    assert.ok(accepted);
    assert.equal(accepted!.status, "accepted-risk");
    assert.equal(accepted!.actor, "carol");
  } finally {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("jsonl store touch all updates lastSeen", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "forgeiq-findings-"));
  const file = path.join(dir, "findings.jsonl");
  const store = new JsonlFindingsStore(file);
  try {
    await store.insert(makeFinding({ fingerprint: "fp-1" }));
    await store.insert(makeFinding({ fingerprint: "fp-2" }));

    const before = await store.findByFingerprint("fp-1");
    const firstSeen = before!.lastSeen;

    // Advance time
    await new Promise((r) => setTimeout(r, 10));
    await store.touchAll(Date.now());

    const after = await store.findByFingerprint("fp-1");
    assert.ok(after);
    assert.ok(after!.lastSeen >= firstSeen);
  } finally {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("jsonl store persists across instances", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "forgeiq-findings-"));
  const file = path.join(dir, "findings.jsonl");
  try {
    const store1 = new JsonlFindingsStore(file);
    await store1.insert(makeFinding({ fingerprint: "fp-persist", status: "open" }));
    await store1.close();

    const store2 = new JsonlFindingsStore(file);
    const found = await store2.findByFingerprint("fp-persist");
    assert.ok(found);
    assert.equal(found!.fingerprint, "fp-persist");
    assert.equal(found!.status, "open");
    await store2.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("jsonl store handles missing file gracefully", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "forgeiq-findings-"));
  const file = path.join(dir, "nonexistent.jsonl");
  const store = new JsonlFindingsStore(file);
  try {
    const found = await store.findByFingerprint("fp-any");
    assert.equal(found, null);

    const result = await store.insert(makeFinding({ fingerprint: "fp-new" }));
    assert.equal(result.fingerprint, "fp-new");
  } finally {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
