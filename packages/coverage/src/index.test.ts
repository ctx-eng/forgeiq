import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  measureChangedLineCoverage,
  readCoverageReport,
  renderCoverageMarkdown
} from "./index.js";

test("reads LCOV coverage and reports line, function, and branch totals", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "forgeiq-coverage-"));
  try {
    const reportPath = path.join(directory, "lcov.info");
    await writeFile(reportPath, [
      "TN:",
      "SF:src/a.ts",
      "FN:1,run",
      "FNDA:2,run",
      "FNF:1",
      "FNH:1",
      "DA:1,2",
      "DA:2,0",
      "LF:2",
      "LH:1",
      "BRDA:1,0,0,1",
      "BRDA:1,0,1,-",
      "BRF:2",
      "BRH:1",
      "end_of_record"
    ].join("\n"), "utf8");
    const report = await readCoverageReport(reportPath);
    assert.equal(report.format, "lcov");
    assert.deepEqual(report.totals.lines, { found: 2, hit: 1 });
    assert.deepEqual(report.totals.functions, { found: 1, hit: 1 });
    assert.deepEqual(report.totals.branches, { found: 2, hit: 1 });
    assert.match(renderCoverageMarkdown(report), /50\.0%/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("reads Istanbul JSON and measures changed lines against executable coverage", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "forgeiq-coverage-"));
  try {
    const sourcePath = path.join(directory, "src", "a.ts");
    const reportPath = path.join(directory, "coverage-final.json");
    await writeFile(reportPath, JSON.stringify({
      [sourcePath]: {
        s: { "0": 1, "1": 0 },
        statementMap: {
          "0": { start: { line: 1, column: 0 }, end: { line: 1, column: 10 } },
          "1": { start: { line: 2, column: 0 }, end: { line: 2, column: 10 } }
        },
        f: { "0": 1 },
        b: { "0": [1, 0] },
        fnMap: {},
        branchMap: {}
      }
    }), "utf8");
    const report = await readCoverageReport(reportPath);
    const changed = measureChangedLineCoverage({
      repositoryRoot: directory,
      base: "main",
      head: "HEAD",
      files: [{
        path: "src/a.ts",
        status: "modified",
        additions: 2,
        deletions: 0,
        changedRanges: [{ start: 1, end: 3 }]
      }]
    }, report);
    assert.equal(changed.summary.changedLineCoveragePercent, 50);
    assert.deepEqual(changed.files[0]?.missedLines, [2]);
    assert.equal(changed.files[0]?.nonExecutableChangedLines, 1);
    assert.equal(changed.summary.overallLineCoveragePercent, 50);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
