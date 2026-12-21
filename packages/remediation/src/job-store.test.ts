import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { createRemediationJob, transition } from "./state-machine.js";
import { InMemoryRemediationJobStore, JsonlRemediationJobStore } from "./job-store.js";
import type { RemediationJob } from "./types.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");

function sampleJob(id: string, fingerprint: string, repository = "o/r"): RemediationJob {
  const job = createRemediationJob({ id, repository, findingFingerprint: fingerprint, now: NOW });
  return transition(job, "patch-generated", { now: NOW, actor: "test" });
}

describe("RemediationJobStore", () => {
  it("in-memory store round-trips jobs", async () => {
    const store = new InMemoryRemediationJobStore();
    const job = sampleJob("j1", "fp1");
    await store.save(job);
    assert.deepEqual(await store.get("j1"), job);
    assert.equal((await store.findByFinding("fp1"))?.id, "j1");
    assert.equal((await store.listByRepository("o/r")).length, 1);
    assert.equal((await store.listByRepository("other/repo")).length, 0);
    // save replaces by id
    await store.save(transition(job, "validating", { now: NOW }));
    assert.equal((await store.get("j1"))?.state, "validating");
  });

  it("jsonl store persists across instances", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "remediation-jobs-"));
    try {
      const file = path.join(dir, "jobs.jsonl");
      await new JsonlRemediationJobStore(file).save(sampleJob("j2", "fp2"));
      const reloaded = new JsonlRemediationJobStore(file);
      assert.equal((await reloaded.get("j2"))?.findingFingerprint, "fp2");
      const raw = await readFile(file, "utf8");
      assert.ok(raw.trim().length > 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
