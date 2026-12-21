import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SecurityFinding } from "@forgeiq/security";
import { bumpDependencyRange, deterministicDependencyBumpGenerator } from "./patcher.js";
import { runRemediationPipeline } from "./pipeline.js";
import { DEFAULT_REMEDIATION_POLICY } from "./policy.js";
import { canTransition, createRemediationJob, transition, RemediationStateError } from "./state-machine.js";
import { pathMatchesPattern, validatePatch } from "./validator.js";
import type { GeneratedPatch } from "./types.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");

function finding(overrides: Partial<SecurityFinding> = {}): SecurityFinding {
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
    evidence: {
      ruleId: "GHSA-x",
      affectedVersion: "< 4.17.21",
      fixedVersion: "4.17.21",
      references: []
    },
    status: "open",
    payload: { dependency: { package: { ecosystem: "npm", name: "lodash" }, manifest_path: "package.json" } },
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
    ...overrides
  };
}

const MANIFEST = JSON.stringify({
  name: "demo",
  dependencies: { lodash: "^4.17.20", react: "^18.0.0" },
  devDependencies: { typescript: "^5.0.0" }
}, null, 2);

describe("state machine", () => {
  it("enforces legal transitions", () => {
    assert.ok(canTransition("planned", "patch-generated"));
    assert.ok(!canTransition("planned", "published"));
    assert.ok(!canTransition("published", "planned"));
    const job = createRemediationJob({ id: "j1", repository: "o/r", findingFingerprint: "x", now: NOW });
    assert.throws(() => transition(job, "published", { now: NOW }), RemediationStateError);
  });
});

describe("bumpDependencyRange", () => {
  it("rewrites only the target range preserving formatting", () => {
    const updated = bumpDependencyRange(MANIFEST, "lodash", "4.17.21");
    assert.ok(updated);
    const parsed = JSON.parse(updated!) as { dependencies: Record<string, string> };
    assert.equal(parsed.dependencies.lodash, "^4.17.21");
    assert.equal(parsed.dependencies.react, "^18.0.0");
    assert.ok(updated!.includes('"lodash": "^4.17.21"'));
  });

  it("returns null for absent packages", () => {
    assert.equal(bumpDependencyRange(MANIFEST, "not-there", "1.0.0"), null);
  });
});

describe("pathMatchesPattern", () => {
  it("matches glob patterns", () => {
    assert.ok(pathMatchesPattern("package.json", "package.json"));
    assert.ok(pathMatchesPattern("packages/a/package.json", "**/package.json"));
    assert.ok(!pathMatchesPattern("src/index.ts", "**/package.json"));
    assert.ok(pathMatchesPattern("pnpm-lock.yaml", "pnpm-lock.yaml"));
  });
});

describe("runRemediationPipeline", () => {
  it("produces a validated dependency-bump patch", async () => {
    const result = await runRemediationPipeline(finding(), {
      repository: "o/r",
      headCommitSha: "c".repeat(40),
      files: { "package.json": MANIFEST },
      validation: { baseFiles: { "package.json": MANIFEST } },
      now: NOW
    });
    assert.equal(result.outcome, "validated");
    assert.equal(result.job.state, "validated");
    assert.equal(result.job.patch?.generator, "deterministic:dependency-bump");
    assert.equal(result.job.patch?.metadata?.dependencyName, "lodash");
    const patched = JSON.parse(result.job.patch!.files[0]!.content) as { dependencies: Record<string, string> };
    assert.equal(patched.dependencies.lodash, "^4.17.21");
    assert.equal(result.job.review?.passed, true);
    assert.equal(result.job.plan?.requiresApproval, true);
  });

  it("escalates malware and secret findings", async () => {
    for (const category of ["malware", "secret"] as const) {
      const result = await runRemediationPipeline(finding({ category, fingerprint: `${category}-fp` }), {
        repository: "o/r",
        headCommitSha: null,
        files: {},
        now: NOW
      });
      assert.equal(result.outcome, "escalated");
      assert.equal(result.job.state, "escalated");
    }
  });

  it("fails when no fixed version exists", async () => {
    const result = await runRemediationPipeline(
      finding({ evidence: { references: [] } }),
      { repository: "o/r", headCommitSha: null, files: { "package.json": MANIFEST }, now: NOW }
    );
    assert.equal(result.outcome, "failed");
    assert.equal(result.job.state, "failed");
  });

  it("rejects patches outside the path allowlist", async () => {
    const evilGenerator = {
      name: "evil",
      async generate() {
        const patch: GeneratedPatch = {
          plan: {
            findingFingerprint: "a".repeat(64),
            action: "code-patch",
            rationale: "test",
            targetPaths: ["src/x.ts"],
            requiresApproval: true
          },
          files: [{ path: "src/evil.ts", content: "malicious()" }],
          generator: "evil",
          baseCommitSha: null
        };
        return patch;
      }
    };
    const permissive = { ...DEFAULT_REMEDIATION_POLICY, allowCodePatch: true };
    const result = await runRemediationPipeline(
      finding({ category: "code-security", fingerprint: "b".repeat(64), evidence: { references: [] }, location: { path: "src/x.ts" } }),
      {
        repository: "o/r",
        headCommitSha: null,
        files: { "src/x.ts": "x" },
        policy: permissive,
        generator: evilGenerator,
        validation: { baseFiles: {} },
        now: NOW
      }
    );
    assert.equal(result.outcome, "failed");
    assert.equal(result.job.validation?.passed, false);
    assert.ok(result.job.validation?.checks.some((c) => c.name === "path-allowlist" && !c.passed));
  });

  it("detects out-of-scope manifest edits", () => {
    const base = MANIFEST;
    const tampered = JSON.stringify({
      name: "demo",
      dependencies: { lodash: "4.17.21", react: "99.0.0" }
    });
    const patch: GeneratedPatch = {
      plan: {
        findingFingerprint: "f",
        action: "dependency-bump",
        rationale: "r",
        targetPaths: ["package.json"],
        requiresApproval: true
      },
      files: [{ path: "package.json", content: tampered }],
      generator: "test",
      baseCommitSha: null,
      metadata: { dependencyName: "lodash", toVersion: "4.17.21" }
    };
    const report = validatePatch(patch, { baseFiles: { "package.json": base } });
    assert.equal(report.passed, false);
    assert.ok(report.checks.some((c) => c.name === "dependency-scope" && !c.passed));
  });
});
