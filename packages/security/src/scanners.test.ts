import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  eslintJsonAdapter,
  ruffJsonAdapter,
  clippyJsonAdapter,
  goVetJsonAdapter,
  semgrepJsonAdapter
} from "./scanners.js";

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

describe("ruffJsonAdapter", () => {
  const RUFF_OUTPUT = JSON.stringify([
    {
      code: "F401",
      rule: "flake8-unused-import",
      message: "unused import",
      filename: "src/a.py",
      location: { row: 1, col: 8 },
      end_location: { row: 1, col: 14 },
      severity: "ERROR",
      source: "import os"
    },
    {
      code: "E501",
      rule: "pycodestyle-line-too-long",
      message: "line too long (88 > 79 characters)",
      filename: "src/b.py",
      location: { row: 5, col: 80 },
      end_location: { row: 5, col: 88 },
      severity: "WARNING",
      source: "x = 1"
    }
  ]);

  it("parses Ruff JSON output into code-quality findings", () => {
    const findings = ruffJsonAdapter.parse(RUFF_OUTPUT, { repository: "o/r", now: NOW });
    assert.equal(findings.length, 2);
    const error = findings.find((f) => f.evidence.ruleId === "flake8-unused-import")!;
    assert.equal(error.category, "code-quality");
    assert.equal(error.severity, "high");
    assert.equal(error.source.provider, "ruff");
    assert.equal(error.location?.path, "src/a.py");
    assert.equal(error.location?.startLine, 1);
    const warning = findings.find((f) => f.evidence.ruleId === "pycodestyle-line-too-long")!;
    assert.equal(warning.severity, "medium");
    assert.equal(warning.location?.path, "src/b.py");
    assert.equal(warning.location?.startLine, 5);
  });

  it("produces stable fingerprints across runs", () => {
    const a = ruffJsonAdapter.parse(RUFF_OUTPUT, { repository: "o/r", now: NOW });
    const b = ruffJsonAdapter.parse(RUFF_OUTPUT, { repository: "o/r", now: new Date("2027-01-01") });
    assert.deepEqual(a.map((f) => f.fingerprint).sort(), b.map((f) => f.fingerprint).sort());
  });

  it("rejects non-JSON output", () => {
    assert.throws(() => ruffJsonAdapter.parse("not json", { repository: "o/r" }));
  });

  it("rejects non-array output", () => {
    assert.throws(() => ruffJsonAdapter.parse('{"not": "array"}', { repository: "o/r" }));
  });
});

describe("clippyJsonAdapter", () => {
  const CLIPPY_OUTPUT = JSON.stringify([
    {
      message: {
        code: { code: "clippy::needless_borrow" },
        level: "warning",
        message: "needless borrow",
        spans: [{ file_name: "src/main.rs", line_start: 10, col_start: 1, line_end: 10, col_end: 5 }]
      }
    },
    {
      message: {
        code: { code: "clippy::clone_on_ref_ptr" },
        level: "error",
        message: "unnecessary clone",
        spans: [{ file_name: "src/lib.rs", line_start: 3, col_start: 2, line_end: 3, col_end: 10 }]
      }
    }
  ]);

  it("parses Clippy JSON output into code-quality findings", () => {
    const findings = clippyJsonAdapter.parse(CLIPPY_OUTPUT, { repository: "o/r", now: NOW });
    assert.equal(findings.length, 2);
    const warning = findings.find((f) => f.evidence.ruleId === "clippy::needless_borrow")!;
    assert.equal(warning.category, "code-quality");
    assert.equal(warning.severity, "medium");
    assert.equal(warning.source.provider, "clippy");
    assert.equal(warning.location?.path, "src/main.rs");
    assert.equal(warning.location?.startLine, 10);
    const error = findings.find((f) => f.evidence.ruleId === "clippy::clone_on_ref_ptr")!;
    assert.equal(error.severity, "high");
    assert.equal(error.location?.path, "src/lib.rs");
    assert.equal(error.location?.startLine, 3);
  });

  it("produces stable fingerprints across runs", () => {
    const a = clippyJsonAdapter.parse(CLIPPY_OUTPUT, { repository: "o/r", now: NOW });
    const b = clippyJsonAdapter.parse(CLIPPY_OUTPUT, { repository: "o/r", now: new Date("2027-01-01") });
    assert.deepEqual(a.map((f) => f.fingerprint).sort(), b.map((f) => f.fingerprint).sort());
  });

  it("rejects non-JSON output", () => {
    assert.throws(() => clippyJsonAdapter.parse("not json", { repository: "o/r" }));
  });
});

describe("goVetJsonAdapter", () => {
  const GO_VET_OUTPUT = JSON.stringify([
    {
      File: "src/a.go",
      Pos: "src/a.go:10:5",
      Line: 10,
      Col: 5,
      EndLine: 10,
      EndCol: 8,
      ErrorCategory: "printf",
      Code: "printf",
      Message: "call to fmt.Sprintf has possible formatting issue"
    },
    {
      File: "src/b.go",
      Pos: "src/b.go:20:1",
      Line: 20,
      Col: 1,
      EndLine: 20,
      EndCol: 15,
      ErrorCategory: "composites",
      Code: "composites",
      Message: "composite literal uses unkeyed fields"
    }
  ]);

  it("parses go vet JSON output into code-quality findings", () => {
    const findings = goVetJsonAdapter.parse(GO_VET_OUTPUT, { repository: "o/r", now: NOW });
    assert.equal(findings.length, 2);
    const finding = findings.find((f) => f.evidence.ruleId === "printf")!;
    assert.equal(finding.category, "code-quality");
    assert.equal(finding.severity, "medium");
    assert.equal(finding.source.provider, "go vet");
    assert.equal(finding.location?.path, "src/a.go");
    assert.equal(finding.location?.startLine, 10);
    assert.ok(finding.evidence.references.includes("src/a.go:10:5"));
  });

  it("produces stable fingerprints across runs", () => {
    const a = goVetJsonAdapter.parse(GO_VET_OUTPUT, { repository: "o/r", now: NOW });
    const b = goVetJsonAdapter.parse(GO_VET_OUTPUT, { repository: "o/r", now: new Date("2027-01-01") });
    assert.deepEqual(a.map((f) => f.fingerprint).sort(), b.map((f) => f.fingerprint).sort());
  });

  it("rejects non-JSON output", () => {
    assert.throws(() => goVetJsonAdapter.parse("not json", { repository: "o/r" }));
  });
});

describe("semgrepJsonAdapter", () => {
  const SEMGREP_OUTPUT = JSON.stringify({
    results: [
      {
        check_id: "python.lang.security.audit.dangerous-eval-use",
        path: "src/app.py",
        start: { line: 10, col: 1 },
        end: { line: 10, col: 8 },
        extra: { message: "Use of eval detected", severity: "WARNING" }
      },
      {
        check_id: "javascript.lang.security.eval-detected",
        path: "src/index.js",
        start: { line: 3, col: 5 },
        end: { line: 3, col: 20 },
        extra: { message: "eval() can be dangerous", severity: "ERROR" }
      }
    ]
  });

  it("parses Semgrep JSON output into code-quality findings", () => {
    const findings = semgrepJsonAdapter.parse(SEMGREP_OUTPUT, { repository: "o/r", now: NOW });
    assert.equal(findings.length, 2);
    const warning = findings.find((f) => f.evidence.ruleId === "python.lang.security.audit.dangerous-eval-use")!;
    assert.equal(warning.category, "code-quality");
    assert.equal(warning.severity, "medium");
    assert.equal(warning.source.provider, "semgrep");
    assert.equal(warning.location?.path, "src/app.py");
    assert.equal(warning.location?.startLine, 10);
    const error = findings.find((f) => f.evidence.ruleId === "javascript.lang.security.eval-detected")!;
    assert.equal(error.severity, "high");
    assert.equal(error.location?.path, "src/index.js");
    assert.equal(error.location?.startLine, 3);
  });

  it("produces stable fingerprints across runs", () => {
    const a = semgrepJsonAdapter.parse(SEMGREP_OUTPUT, { repository: "o/r", now: NOW });
    const b = semgrepJsonAdapter.parse(SEMGREP_OUTPUT, { repository: "o/r", now: new Date("2027-01-01") });
    assert.deepEqual(a.map((f) => f.fingerprint).sort(), b.map((f) => f.fingerprint).sort());
  });

  it("rejects non-JSON output", () => {
    assert.throws(() => semgrepJsonAdapter.parse("not json", { repository: "o/r" }));
  });

  it("rejects non-object output", () => {
    assert.throws(() => semgrepJsonAdapter.parse('[1,2,3]', { repository: "o/r" }));
  });

  it("rejects output without results array", () => {
    assert.throws(() => semgrepJsonAdapter.parse('{"not_results": []}', { repository: "o/r" }));
  });
});
