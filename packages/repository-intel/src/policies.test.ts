import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ArchitecturePolicyDocument, RepositoryIndex } from "@forgeiq/contracts";
import { scanRepository, createRepositoryContextReport, renderMarkdownReport } from "./index.js";
import { evaluateArchitecturePolicies } from "./policies/index.js";
import { globMatch, parseArchitecturePolicyDocument } from "./policies/index.js";

async function fixtureIndex(): Promise<{ root: string; index: RepositoryIndex; cleanup: () => Promise<void> }> {
  const root = await mkdtemp(path.join(os.tmpdir(), "forgeiq-policy-"));
  const write = async (relative: string, content: string) => {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  };
  await write("package.json", JSON.stringify({ name: "fixture", private: true, workspaces: ["packages/*"] }));
  await write("packages/app/package.json", JSON.stringify({
    name: "@fixture/app",
    private: true,
    dependencies: { "@fixture/infra": "workspace:*" }
  }));
  await write("packages/infra/package.json", JSON.stringify({
    name: "@fixture/infra",
    private: true,
    dependencies: { "@fixture/app": "workspace:*" }
  }));
  await write("packages/app/src/main.ts", 'import { secret } from "@fixture/infra";\nexport const app = secret;\n');
  await write("packages/infra/src/index.ts", 'import { app } from "@fixture/app";\nexport const secret = app;\n');
  const index = await scanRepository(root, { cache: false });
  return { root, index, cleanup: () => rm(root, { recursive: true, force: true }) };
}

test("glob matcher handles segments, wildcards and double-star", () => {
  assert.ok(globMatch("apps/*/src/**", "apps/web/src/lib/deep/file.ts"));
  assert.ok(globMatch("packages/**/src/**", "packages/a/src/index.ts"));
  assert.ok(globMatch("src/*.ts", "src/app.ts"));
  assert.ok(!globMatch("src/*.ts", "src/lib/app.ts"));
  assert.ok(globMatch("**/index.ts", "a/b/index.ts"));
  assert.ok(!globMatch("apps/*", "apps/web/src/main.ts"));
});

test("schema validation rejects malformed documents", () => {
  assert.throws(() => parseArchitecturePolicyDocument(null), /JSON object/);
  assert.throws(() => parseArchitecturePolicyDocument({ version: 2, policies: [] }), /version must be 1/);
  assert.throws(() => parseArchitecturePolicyDocument({ version: 1, policies: [{ id: "x", severity: "high", rule: { type: "nope" } }] }), /rule.type/);
  assert.throws(() => parseArchitecturePolicyDocument({
    version: 1,
    policies: [{ id: "x", severity: "high", rule: { type: "forbidden-file-import", from: "a", to: "b" }, exemptions: [{ reason: "r" }] }]
  }), /actor/);
  assert.throws(() => parseArchitecturePolicyDocument({
    version: 1,
    policies: [{
      id: "x", severity: "high",
      rule: { type: "forbidden-file-import", from: "a", to: "b" },
      exemptions: [{ actor: "a", reason: "r", expires: "not-a-date", edge: "a->b" }]
    }]
  }), /expires/);
  assert.throws(() => parseArchitecturePolicyDocument({
    version: 1,
    policies: [
      { id: "dup", severity: "low", rule: { type: "dependency-cycle" } },
      { id: "dup", severity: "low", rule: { type: "dependency-cycle" } }
    ]
  }), /duplicate policy id/);
});

test("forbidden-file-import reports concrete edges with stable fingerprints", async () => {
  const { index, cleanup } = await fixtureIndex();
  try {
    const document: ArchitecturePolicyDocument = {
      version: 1,
      policies: [{
        id: "no-app-to-infra",
        severity: "high",
        rule: { type: "forbidden-file-import", from: "packages/app/**", to: "packages/infra/**" }
      }]
    };
    const first = await evaluateArchitecturePolicies(index, document, Date.parse("2026-01-01T00:00:00Z"));
    const second = await evaluateArchitecturePolicies(index, document, Date.parse("2026-06-01T00:00:00Z"));
    assert.equal(first.violations.length, 1);
    const violation = first.violations[0]!;
    assert.equal(violation.policyId, "no-app-to-infra");
    assert.equal(violation.ruleType, "forbidden-file-import");
    assert.equal(violation.path, "packages/app/src/main.ts");
    assert.equal(violation.evidence, "packages/app/src/main.ts->packages/infra/src/index.ts");
    assert.equal(violation.severity, "high");
    // Fingerprints are edge-based and stable across evaluation time.
    assert.equal(violation.fingerprint, second.violations[0]!.fingerprint);
    assert.match(violation.fingerprint, /^[0-9a-f]{16}$/);
  } finally {
    await cleanup();
  }
});

test("forbidden-package-dependency and dependency-cycle evaluate the workspace graph", async () => {
  const { index, cleanup } = await fixtureIndex();
  try {
    const document: ArchitecturePolicyDocument = {
      version: 1,
      policies: [
        { id: "no-app-dep-on-infra", severity: "critical", rule: { type: "forbidden-package-dependency", from: "@fixture/app", to: "@fixture/infra" } },
        { id: "no-package-cycles", severity: "medium", rule: { type: "dependency-cycle", scope: "packages" } }
      ]
    };
    const result = await evaluateArchitecturePolicies(index, document);
    assert.equal(result.evaluatedPolicies, 2);
    const packageViolation = result.violations.find((item) => item.policyId === "no-app-dep-on-infra");
    assert.ok(packageViolation);
    assert.equal(packageViolation.evidence, "@fixture/app->@fixture/infra");
    const cycle = result.violations.find((item) => item.policyId === "no-package-cycles");
    assert.ok(cycle);
    assert.equal(cycle.ruleType, "dependency-cycle");
    assert.ok(cycle.evidence.includes("@fixture/app"));
    assert.ok(cycle.evidence.includes("@fixture/infra"));
  } finally {
    await cleanup();
  }
});

test("exemptions suppress violations and expired exemptions re-report them", async () => {
  const { index, cleanup } = await fixtureIndex();
  try {
    const edge = "packages/app/src/main.ts->packages/infra/src/index.ts";
    const document: ArchitecturePolicyDocument = {
      version: 1,
      policies: [{
        id: "no-app-to-infra",
        severity: "high",
        rule: { type: "forbidden-file-import", from: "packages/app/**", to: "packages/infra/**" },
        exemptions: [
          { edge, actor: "neil", reason: "temporary migration bridge", expires: "2020-01-01" },
          { path: "packages/app/**", actor: "neil", reason: "app-layer exception" }
        ]
      }]
    };
    const result = await evaluateArchitecturePolicies(index, document, Date.parse("2026-01-01T00:00:00Z"));
    // The expired edge exemption does not apply; the path exemption does.
    assert.equal(result.violations.length, 0);
    assert.equal(result.suppressed.length, 1);
    assert.equal(result.suppressed[0]!.actor, "neil");
    assert.equal(result.suppressed[0]!.reason, "app-layer exception");
    assert.ok(result.warnings.some((warning) => warning.includes("expired")));

    const activeDocument: ArchitecturePolicyDocument = {
      version: 1,
      policies: [{
        ...document.policies[0]!,
        exemptions: [{ edge, actor: "neil", reason: "approved exception", expires: "2099-01-01" }]
      }]
    };
    const active = await evaluateArchitecturePolicies(index, activeDocument, Date.parse("2026-01-01T00:00:00Z"));
    assert.equal(active.violations.length, 0);
    assert.equal(active.suppressed.length, 1);
    assert.equal(active.suppressed[0]!.expires, "2099-01-01");
  } finally {
    await cleanup();
  }
});

test("context report carries policy evaluation into markdown output", async () => {
  const { root, index, cleanup } = await fixtureIndex();
  try {
    const document: ArchitecturePolicyDocument = {
      version: 1,
      policies: [{ id: "no-cycles", severity: "low", rule: { type: "dependency-cycle" } }]
    };
    const report = await createRepositoryContextReport(index, {
      repositoryRoot: root, base: null, head: null, files: []
    }, { policies: document });
    assert.ok(report.policyEvaluation);
    assert.ok(report.policyEvaluation.violations.length > 0);
    const markdown = renderMarkdownReport(report);
    assert.ok(markdown.includes("## Architecture policies"));
    assert.ok(markdown.includes("no-cycles"));
    assert.ok(report.warnings.some((warning) => warning.includes("Architecture policies reported")));
  } finally {
    await cleanup();
  }
});
