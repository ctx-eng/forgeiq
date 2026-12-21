import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SecurityFinding } from "@forgeiq/security";
import type { ReviewModelProvider, ReviewProviderInput } from "@forgeiq/reviewer";
import { createAiPatchGenerator } from "./ai-patch.js";
import { runRemediationPipeline } from "./pipeline.js";
import { DEFAULT_REMEDIATION_POLICY } from "./policy.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");

function codeFinding(): SecurityFinding {
  return {
    id: "f1",
    fingerprint: "c".repeat(64),
    repository: "acme/demo",
    commitSha: null,
    category: "code-security",
    source: { provider: "local:sarif" },
    severity: "high",
    confidence: 0.9,
    title: "SQL injection in query builder",
    description: "User input concatenated into SQL",
    location: { path: "src/db.ts", startLine: 10, endLine: 12 },
    evidence: { ruleId: "sql-injection", references: ["https://example.com/cwe-89"] },
    status: "open",
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString()
  };
}

function fakeProvider(payload: unknown, captured?: { input?: ReviewProviderInput }): ReviewModelProvider {
  return {
    name: "fake-model",
    async review(input: ReviewProviderInput) {
      if (captured) captured.input = input;
      return { findings: payload, provider: "fake-model", model: "fake-1" };
    }
  };
}

const CODE_POLICY = {
  ...DEFAULT_REMEDIATION_POLICY,
  allowCodePatch: true,
  allowedPathPatterns: ["**"]
};

const SOURCE = "export function query(userInput: string) {\n  return db.exec(\"SELECT * FROM u WHERE name='\" + userInput + \"'\");\n}\n";

describe("createAiPatchGenerator", () => {
  it("generates a patch from model output within target paths", async () => {
    const captured: { input?: ReviewProviderInput } = {};
    const generator = createAiPatchGenerator({
      provider: fakeProvider({ files: [{ path: "src/db.ts", content: "export function query(u: string) { return db.exec(u); }\n" }] }, captured)
    });
    const result = await runRemediationPipeline(codeFinding(), {
      repository: "acme/demo",
      headCommitSha: null,
      files: { "src/db.ts": SOURCE },
      policy: CODE_POLICY,
      generator,
      now: NOW
    });
    assert.equal(result.outcome, "validated");
    assert.equal(result.job.patch?.generator, "ai:fake-model");
    assert.equal(result.job.patch?.files[0]?.path, "src/db.ts");
    // The model received the finding context and source.
    assert.ok(captured.input?.instructions.includes("SQL injection"));
    assert.equal(captured.input?.changedFiles[0]?.path, "src/db.ts");
  });

  it("drops model files outside the allowed target paths", async () => {
    const generator = createAiPatchGenerator({
      provider: fakeProvider({
        files: [
          { path: "src/db.ts", content: "fixed" },
          { path: "src/evil.ts", content: "pwned" },
          { path: "README.md", content: "changed" }
        ]
      })
    });
    const result = await runRemediationPipeline(codeFinding(), {
      repository: "acme/demo",
      headCommitSha: null,
      files: { "src/db.ts": SOURCE, "src/evil.ts": "x", "README.md": "y" },
      policy: CODE_POLICY,
      candidatePaths: ["src/db.ts"],
      generator,
      now: NOW
    });
    assert.equal(result.outcome, "validated");
    assert.deepEqual(result.job.patch?.files.map((f) => f.path), ["src/db.ts"]);
  });

  it("fails when the model returns no usable files", async () => {
    const generator = createAiPatchGenerator({ provider: fakeProvider({ files: [] }) });
    const result = await runRemediationPipeline(codeFinding(), {
      repository: "acme/demo",
      headCommitSha: null,
      files: { "src/db.ts": SOURCE },
      policy: CODE_POLICY,
      generator,
      now: NOW
    });
    assert.equal(result.outcome, "failed");
  });

  it("fails when no source content is available for target paths", async () => {
    const generator = createAiPatchGenerator({ provider: fakeProvider({ files: [] }) });
    const result = await runRemediationPipeline(codeFinding(), {
      repository: "acme/demo",
      headCommitSha: null,
      files: {},
      policy: CODE_POLICY,
      generator,
      now: NOW
    });
    assert.equal(result.outcome, "failed");
  });

  it("rejects non-code-patch actions", async () => {
    const generator = createAiPatchGenerator({ provider: fakeProvider({}) });
    await assert.rejects(
      generator.generate({
        plan: { findingFingerprint: "x", action: "dependency-bump", rationale: "r", targetPaths: [], requiresApproval: true },
        finding: codeFinding(),
        files: {},
        baseCommitSha: null
      }),
      /cannot handle action/
    );
  });
});
