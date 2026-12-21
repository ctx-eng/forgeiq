import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { eslintJsonAdapter } from "./scanners.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");

const ESLINT_OUTPUT = JSON.stringify([
  {
    filePath: "/repo/src/a.ts",
    messages: [
      { ruleId: "no-unused-vars", severity: 2, message: "'x' is defined but never used", line: 10, column: 7, endLine: 10, endColumn: 8 },
      { ruleId: "eqeqeq", severity: 1, message: "Expected '==='", line: 20, column: 3 },
      { ruleId: null, severity: 2, message: "Parsing error", line: 1, column: 1, fatal: true }
    ]
  },
  { filePath: "/repo/src/b.ts", messages: [], errorCount: 0, warningCount: 0 }
]);

describe("eslintJsonAdapter", () => {
  it("parses ESLint JSON output into code-quality findings", () => {
    const findings = eslintJsonAdapter.parse(ESLINT_OUTPUT, { repository: "o/r", now: NOW });
    assert.equal(findings.length, 2);
    const error = findings.find((f) => f.evidence.ruleId === "no-unused-vars")!;
    assert.equal(error.category, "code-quality");
    assert.equal(error.severity, "high");
    assert.equal(error.source.provider, "eslint");
    assert.equal(error.location?.path, "/repo/src/a.ts");
    assert.equal(error.location?.startLine, 10);
    const warning = findings.find((f) => f.evidence.ruleId === "eqeqeq")!;
    assert.equal(warning.severity, "medium");
  });

  it("skips fatal parse messages without a rule id", () => {
    const findings = eslintJsonAdapter.parse(ESLINT_OUTPUT, { repository: "o/r", now: NOW });
    assert.ok(findings.every((f) => f.evidence.ruleId !== "eslint/parse-error" || f.evidence.ruleId === null));
    assert.equal(findings.filter((f) => f.title.includes("Parsing error")).length, 0);
  });

  it("produces stable fingerprints across runs", () => {
    const a = eslintJsonAdapter.parse(ESLINT_OUTPUT, { repository: "o/r", now: NOW });
    const b = eslintJsonAdapter.parse(ESLINT_OUTPUT, { repository: "o/r", now: new Date("2027-01-01") });
    assert.deepEqual(a.map((f) => f.fingerprint).sort(), b.map((f) => f.fingerprint).sort());
  });

  it("rejects non-JSON output", () => {
    assert.throws(() => eslintJsonAdapter.parse("not json", { repository: "o/r" }));
  });
});
