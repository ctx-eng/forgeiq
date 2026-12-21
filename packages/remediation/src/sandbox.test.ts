import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { InMemorySecurityFindingsStore, type SecurityFinding } from "@forgeiq/security";
import { runRemediationPipeline, type RemediationExecutionCheck } from "./pipeline.js";
import { runRemediationSweep } from "./sweep.js";
import { InMemoryRemediationJobStore } from "./job-store.js";
import { DockerSandboxExecutor, dockerAvailable, type SandboxExecutor, type SandboxExecutionResult } from "./sandbox.js";

const NOW = new Date("2024-01-01T00:00:00.000Z");

function makeFinding(overrides: Partial<SecurityFinding> = {}): SecurityFinding {
  return {
    id: "f1",
    fingerprint: "a".repeat(64),
    repository: "o/r",
    commitSha: null,
    category: "dependency",
    source: { provider: "github:dependabot", alertId: "1" },
    severity: "high",
    confidence: 1,
    title: "Vulnerable lodash",
    description: "lodash < 4.17.21",
    location: { path: "package.json" },
    evidence: { fixedVersion: "4.17.21", references: [] },
    status: "open",
    payload: { dependency: { package: { name: "lodash" } } },
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
    ...overrides
  };
}

const files = { "package.json": JSON.stringify({ name: "demo", dependencies: { lodash: "4.17.20" } }) };

function fakeExecutor(result: Partial<SandboxExecutionResult>): SandboxExecutor & { calls: number } {
  const executor = {
    name: "fake",
    calls: 0,
    async execute(): Promise<SandboxExecutionResult> {
      executor.calls += 1;
      return {
        exitCode: 0,
        stdout: "",
        stderr: "",
        timedOut: false,
        durationMs: 1,
        ...result
      };
    }
  };
  return executor;
}

function execCheck(executor: SandboxExecutor, command = ["true"]): RemediationExecutionCheck {
  return { executor, command };
}

test("pipeline passes when sandbox execution succeeds", async () => {
  const executor = fakeExecutor({ exitCode: 0 });
  const result = await runRemediationPipeline(makeFinding(), {
    repository: "o/r",
    headCommitSha: null,
    files,
    execution: execCheck(executor, ["npm", "test"]),
    validation: { baseFiles: files }
  });
  assert.equal(result.outcome, "validated");
  assert.equal(executor.calls, 1);
  const check = result.job.validation?.checks.find((c) => c.name.startsWith("sandbox-execution"));
  assert.ok(check);
  assert.equal(check.passed, true);
});

test("pipeline fails when sandbox execution exits non-zero", async () => {
  const executor = fakeExecutor({ exitCode: 1, stderr: "boom" });
  const result = await runRemediationPipeline(makeFinding(), {
    repository: "o/r",
    headCommitSha: null,
    files,
    execution: execCheck(executor),
    validation: { baseFiles: files }
  });
  assert.equal(result.outcome, "failed");
  assert.equal(result.job.state, "failed");
  const check = result.job.validation?.checks.find((c) => c.name.startsWith("sandbox-execution"));
  assert.equal(check?.passed, false);
});

test("pipeline fails when sandbox execution times out", async () => {
  const executor = fakeExecutor({ exitCode: null, timedOut: true, durationMs: 5000 });
  const result = await runRemediationPipeline(makeFinding(), {
    repository: "o/r",
    headCommitSha: null,
    files,
    execution: execCheck(executor),
    validation: { baseFiles: files }
  });
  assert.equal(result.outcome, "failed");
  assert.match(result.job.history.at(-1)?.note ?? "", /timed out/);
});

test("sandbox executor rejects unsafe workspace paths before running docker", async () => {
  const executor = new DockerSandboxExecutor();
  await assert.rejects(
    executor.execute({ files: { "../escape.txt": "x" }, command: ["true"], image: "alpine:3" }),
    /unsafe sandbox path/
  );
  await assert.rejects(
    executor.execute({ files: { "/abs/path": "x" }, command: ["true"], image: "alpine:3" }),
    /unsafe sandbox path/
  );
});

test("sandbox executor rejects empty commands", async () => {
  const executor = new DockerSandboxExecutor();
  await assert.rejects(
    executor.execute({ files: {}, command: [], image: "alpine:3" }),
    /must not be empty/
  );
});

test("lockfile regeneration merges collected files into the patch", async () => {
  const executor: SandboxExecutor = {
    name: "fake",
    async execute(req) {
      assert.ok(req.collectPaths?.includes("package-lock.json"));
      return {
        exitCode: 0,
        stdout: "",
        stderr: "",
        timedOut: false,
        durationMs: 1,
        files: { "package-lock.json": JSON.stringify({ lockfileVersion: 3, packages: { "node_modules/lodash": { version: "4.17.21" } } }) }
      };
    }
  };
  const result = await runRemediationPipeline(makeFinding(), {
    repository: "o/r",
    headCommitSha: null,
    files: { ...files, "package-lock.json": JSON.stringify({ lockfileVersion: 3 }) },
    lockfile: { executor, command: ["npm", "install", "--package-lock-only"], network: "bridge" },
    validation: { baseFiles: files }
  });
  assert.equal(result.outcome, "validated");
  const paths = result.job.patch?.files.map((f) => f.path) ?? [];
  assert.ok(paths.includes("package-lock.json"));
  assert.ok(paths.includes("package.json"));
});

test("lockfile regeneration failure fails the job", async () => {
  const executor = fakeExecutor({ exitCode: 1, stderr: "npm ERR" });
  const result = await runRemediationPipeline(makeFinding(), {
    repository: "o/r",
    headCommitSha: null,
    files: { ...files, "package-lock.json": "{}" },
    lockfile: { executor, command: ["npm", "install"], network: "bridge" },
    validation: { baseFiles: files }
  });
  assert.equal(result.outcome, "failed");
  assert.match(result.job.history.at(-1)?.note ?? "", /lockfile regeneration/);
});

test("lockfile regeneration is skipped when no lockfile is present", async () => {
  const executor = fakeExecutor({ exitCode: 0 });
  const result = await runRemediationPipeline(makeFinding(), {
    repository: "o/r",
    headCommitSha: null,
    files,
    lockfile: { executor, command: ["npm", "install"], network: "bridge" },
    validation: { baseFiles: files }
  });
  assert.equal(result.outcome, "validated");
  assert.equal(executor.calls, 0);
});

test("sandbox executor enforces the execution budget", async () => {
  const executor = new DockerSandboxExecutor({ maxExecutions: 1 });
  // First call consumes the budget (fails later on the unsafe path, but the
  // run is still counted).
  await assert.rejects(
    executor.execute({ files: { "../x": "1" }, command: ["true"], image: "alpine:3" }),
    /unsafe sandbox path/
  );
  await assert.rejects(
    executor.execute({ files: {}, command: ["true"], image: "alpine:3" }),
    /budget exhausted/
  );
});

test("sweep defers findings beyond maxFindings", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "forgeiq-budget-"));
  try {
    await writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "demo", dependencies: { lodash: "4.17.20" } }));
    const findingsStore = new InMemorySecurityFindingsStore();
    for (const fp of ["fp-b1", "fp-b2"]) {
      await findingsStore.upsert(makeFinding({
        id: fp,
        fingerprint: fp,
        payload: { dependency: { package: { name: "lodash" } } }
      }));
    }
    const sweep = await runRemediationSweep({
      repository: "o/r",
      checkoutDir: dir,
      findingsStore,
      jobStore: new InMemoryRemediationJobStore(),
      maxFindings: 1
    });
    assert.equal(sweep.candidates, 1);
    assert.equal(sweep.deferred, 1);
    assert.equal(sweep.results.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const dockerReady = await dockerAvailable();

test("docker sandbox runs a command with materialized files", { skip: !dockerReady }, async () => {
  const executor = new DockerSandboxExecutor();
  const result = await executor.execute({
    files: { "hello.txt": "forgeiq-sandbox-ok" },
    command: ["/bin/sh", "-c", "cat hello.txt"],
    image: "alpine:3",
    timeoutMs: 30_000
  });
  assert.equal(result.timedOut, false);
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /forgeiq-sandbox-ok/);
});

test("docker sandbox propagates non-zero exit codes", { skip: !dockerReady }, async () => {
  const executor = new DockerSandboxExecutor();
  const result = await executor.execute({
    files: {},
    command: ["/bin/sh", "-c", "exit 3"],
    image: "alpine:3",
    timeoutMs: 30_000
  });
  assert.equal(result.exitCode, 3);
  assert.equal(result.timedOut, false);
});

test("docker sandbox has no network access", { skip: !dockerReady }, async () => {
  const executor = new DockerSandboxExecutor();
  const result = await executor.execute({
    files: {},
    command: ["/bin/sh", "-c", "wget -q -T 3 -O /dev/null https://example.com || echo NETFAIL"],
    image: "alpine:3",
    timeoutMs: 30_000
  });
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /NETFAIL/);
});
