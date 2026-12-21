import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSarifFindings } from "./sarif.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");

function sarifDoc(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "CodeQL",
            version: "2.15.0",
            rules: [
              {
                id: "js/sql-injection",
                name: "SQL injection",
                shortDescription: { text: "User input in SQL query" },
                fullDescription: { text: "User-controlled data reaches a SQL query." },
                helpUri: "https://codeql.github.com/js/sql-injection",
                properties: { categories: ["security"], "security-severity": "high" },
                defaultConfiguration: { level: "error" }
              },
              {
                id: "style/unused-var",
                name: "Unused variable",
                properties: { categories: ["maintainability"] }
              }
            ]
          }
        },
        versionControlProvenance: [{ revisionId: "b".repeat(40) }],
        results: [
          {
            ruleId: "js/sql-injection",
            level: "error",
            message: { text: "User input reaches query at line 10" },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: "src/db.ts" },
                  region: { startLine: 10, endLine: 12 }
                }
              }
            ]
          },
          {
            ruleId: "style/unused-var",
            level: "note",
            message: { text: "Variable 'x' is never used" },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: "src/util.ts" },
                  region: { startLine: 3 }
                }
              }
            ]
          }
        ],
        ...overrides
      }
    ]
  };
}

describe("parseSarifFindings", () => {
  it("normalizes SARIF results into findings with provider attribution", () => {
    const findings = parseSarifFindings(sarifDoc(), "o/r", { now: NOW });
    assert.equal(findings.length, 2);
    const security = findings.find((f) => f.evidence.ruleId === "js/sql-injection")!;
    assert.equal(security.category, "code-security");
    assert.equal(security.severity, "high");
    assert.equal(security.source.provider, "sarif:CodeQL");
    assert.equal(security.location?.path, "src/db.ts");
    assert.equal(security.location?.startLine, 10);
    assert.equal(security.commitSha, "b".repeat(40));
    assert.match(security.fingerprint, /^[0-9a-f]{64}$/);

    const quality = findings.find((f) => f.evidence.ruleId === "style/unused-var")!;
    assert.equal(quality.category, "code-quality");
    assert.equal(quality.severity, "low");
  });

  it("is deterministic across parses", () => {
    const a = parseSarifFindings(sarifDoc(), "o/r", { now: NOW });
    const b = parseSarifFindings(sarifDoc(), "o/r", { now: new Date("2027-01-01T00:00:00Z") });
    assert.deepEqual(
      a.map((f) => f.fingerprint).sort(),
      b.map((f) => f.fingerprint).sort()
    );
  });

  it("resolves ruleIndex references", () => {
    const doc = sarifDoc();
    const run = (doc.runs as Record<string, unknown>[])[0]!;
    run.results = [{ ruleIndex: 0, level: "warning", message: { text: "x" } }];
    const findings = parseSarifFindings(doc, "o/r", { now: NOW });
    assert.equal(findings.length, 1);
    assert.equal(findings[0]!.evidence.ruleId, "js/sql-injection");
    assert.equal(findings[0]!.category, "code-security");
  });

  it("skips results without rule or location identity", () => {
    const doc = sarifDoc();
    const run = (doc.runs as Record<string, unknown>[])[0]!;
    run.results = [{ message: { text: "anonymous" } }];
    assert.equal(parseSarifFindings(doc, "o/r", { now: NOW }).length, 0);
  });

  it("rejects non-SARIF documents", () => {
    assert.throws(() => parseSarifFindings({ foo: 1 }, "o/r"));
    assert.throws(() => parseSarifFindings({ version: "1.0", runs: [] }, "o/r"));
  });
});
