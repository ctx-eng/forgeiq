import { readFile } from "node:fs/promises";
import path from "node:path";
import type {
  ChangedLineCoverageFile,
  ChangedLineCoverageReport,
  CoverageCounts,
  CoverageLineHit,
  CoverageReport,
  CoverageReportFormat,
  FileCoverage,
  GitChangeSet
} from "@forgeiq/contracts";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function counts(found: number, hit: number): CoverageCounts {
  return { found, hit };
}

function ratio(value: CoverageCounts): string {
  return value.found === 0 ? "n/a" : `${((value.hit / value.found) * 100).toFixed(1)}%`;
}

function addCounts(target: CoverageCounts, source: CoverageCounts): void {
  target.found += source.found;
  target.hit += source.hit;
}

function sumCounters(value: unknown): CoverageCounts {
  if (!isRecord(value)) return counts(0, 0);
  const numbers = Object.values(value).filter((item): item is number => typeof item === "number" && Number.isFinite(item));
  return counts(numbers.length, numbers.filter((item) => item > 0).length);
}

function branchCounters(value: unknown): CoverageCounts {
  if (!isRecord(value)) return counts(0, 0);
  const branches = Object.values(value).filter(Array.isArray).flat() as unknown[];
  return counts(branches.length, branches.filter((item) => typeof item === "number" && item > 0).length);
}

function lineHitsFromIstanbul(file: JsonRecord): CoverageLineHit[] {
  const statements = isRecord(file.s) ? file.s : {};
  const locations = isRecord(file.statementMap) ? file.statementMap : {};
  const byLine = new Map<number, number[]>();
  for (const [id, rawLocation] of Object.entries(locations)) {
    if (!isRecord(rawLocation) || !isRecord(rawLocation.start)) continue;
    const line = rawLocation.start.line;
    const hitCount = statements[id];
    if (typeof line !== "number" || !Number.isSafeInteger(line) || line < 1 ||
        typeof hitCount !== "number" || !Number.isFinite(hitCount)) continue;
    const lineStatements = byLine.get(line) ?? [];
    lineStatements.push(hitCount);
    byLine.set(line, lineStatements);
  }
  return [...byLine.entries()]
    .map(([line, hits]) => ({ line, hits: Math.min(...hits) }))
    .sort((a, b) => a.line - b.line);
}

function parseIstanbul(value: unknown): CoverageReport {
  if (!isRecord(value)) throw new Error("Istanbul coverage report must be a JSON object.");
  const files: FileCoverage[] = [];
  for (const [filePath, rawFile] of Object.entries(value)) {
    if (!isRecord(rawFile)) throw new Error(`Invalid Istanbul coverage entry for ${filePath}.`);
    const lines = lineHitsFromIstanbul(rawFile);
    const file: FileCoverage = {
      path: filePath,
      format: "istanbul",
      lines: counts(lines.length, lines.filter((line) => line.hits > 0).length),
      statements: sumCounters(rawFile.s),
      functions: sumCounters(rawFile.f),
      branches: branchCounters(rawFile.b),
      executableLines: lines
    };
    files.push(file);
  }
  return makeReport("istanbul", files);
}

interface LcovEntry {
  path: string | null;
  linesFound: number | null;
  linesHit: number | null;
  functionsFound: number | null;
  functionsHit: number | null;
  branchesFound: number | null;
  branchesHit: number | null;
  lines: Map<number, number>;
}

function newLcovEntry(): LcovEntry {
  return {
    path: null,
    linesFound: null,
    linesHit: null,
    functionsFound: null,
    functionsHit: null,
    branchesFound: null,
    branchesHit: null,
    lines: new Map()
  };
}

function nonNegativeInteger(value: string, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`Invalid LCOV ${field} value.`);
  return parsed;
}

function parseLcov(text: string): CoverageReport {
  const files: FileCoverage[] = [];
  let entry = newLcovEntry();
  const flush = (): void => {
    if (!entry.path) {
      if (entry.lines.size > 0) throw new Error("LCOV line data has no source file (SF) record.");
      entry = newLcovEntry();
      return;
    }
    const executableLines = [...entry.lines.entries()]
      .map(([line, hits]) => ({ line, hits }))
      .sort((a, b) => a.line - b.line);
    const lineTotals = counts(entry.linesFound ?? executableLines.length, entry.linesHit ?? executableLines.filter((line) => line.hits > 0).length);
    files.push({
      path: entry.path,
      format: "lcov",
      lines: lineTotals,
      statements: { ...lineTotals },
      functions: counts(entry.functionsFound ?? 0, entry.functionsHit ?? 0),
      branches: counts(entry.branchesFound ?? 0, entry.branchesHit ?? 0),
      executableLines
    });
    entry = newLcovEntry();
  };

  for (const line of text.split(/\r?\n/)) {
    if (line === "end_of_record") {
      flush();
    } else if (line.startsWith("SF:")) {
      if (entry.path !== null || entry.lines.size > 0) flush();
      entry.path = line.slice(3).trim() || null;
    } else if (line.startsWith("DA:")) {
      const [lineText, hitText] = line.slice(3).split(",", 3);
      if (lineText === undefined || hitText === undefined) throw new Error("Invalid LCOV DA record.");
      const lineNumber = nonNegativeInteger(lineText, "line number");
      const hitCount = nonNegativeInteger(hitText, "line hit count");
      if (lineNumber < 1) throw new Error("LCOV line numbers must be positive.");
      entry.lines.set(lineNumber, (entry.lines.get(lineNumber) ?? 0) + hitCount);
    } else if (line.startsWith("LF:")) {
      entry.linesFound = nonNegativeInteger(line.slice(3), "LF");
    } else if (line.startsWith("LH:")) {
      entry.linesHit = nonNegativeInteger(line.slice(3), "LH");
    } else if (line.startsWith("FNF:")) {
      entry.functionsFound = nonNegativeInteger(line.slice(4), "FNF");
    } else if (line.startsWith("FNH:")) {
      entry.functionsHit = nonNegativeInteger(line.slice(4), "FNH");
    } else if (line.startsWith("BRF:")) {
      entry.branchesFound = nonNegativeInteger(line.slice(4), "BRF");
    } else if (line.startsWith("BRH:")) {
      entry.branchesHit = nonNegativeInteger(line.slice(4), "BRH");
    }
  }
  if (entry.path !== null || entry.lines.size > 0) flush();
  if (files.length === 0) throw new Error("LCOV coverage report contains no source file records.");
  return makeReport("lcov", files);
}

function makeReport(format: CoverageReportFormat, files: FileCoverage[]): CoverageReport {
  const totals = {
    lines: counts(0, 0),
    statements: counts(0, 0),
    functions: counts(0, 0),
    branches: counts(0, 0)
  };
  for (const file of files) {
    addCounts(totals.lines, file.lines);
    addCounts(totals.statements, file.statements);
    addCounts(totals.functions, file.functions);
    addCounts(totals.branches, file.branches);
  }
  return {
    schemaVersion: "0.1.0",
    format,
    generatedAt: new Date().toISOString(),
    files,
    totals,
    warnings: []
  };
}

export async function readCoverageReport(filePath: string): Promise<CoverageReport> {
  if (!filePath.trim()) throw new Error("A coverage report path is required.");
  const text = await readFile(filePath, "utf8");
  if (text.trimStart().startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      throw new Error("Coverage report is not valid JSON.");
    }
    return parseIstanbul(parsed);
  }
  return parseLcov(text);
}

export function renderCoverageMarkdown(report: CoverageReport): string {
  const lines = [
    "# Coverage Report",
    "",
    `- Format: ${report.format}`,
    `- Generated: ${report.generatedAt}`,
    `- Files: ${report.files.length}`,
    "",
    "| Metric | Covered | Coverage |",
    "| --- | ---: | ---: |",
    `| Lines | ${report.totals.lines.hit}/${report.totals.lines.found} | ${ratio(report.totals.lines)} |`,
    `| Statements | ${report.totals.statements.hit}/${report.totals.statements.found} | ${ratio(report.totals.statements)} |`,
    `| Functions | ${report.totals.functions.hit}/${report.totals.functions.found} | ${ratio(report.totals.functions)} |`,
    `| Branches | ${report.totals.branches.hit}/${report.totals.branches.found} | ${ratio(report.totals.branches)} |`,
    "",
    "## Files",
    "",
    "| File | Lines | Statements | Functions | Branches |",
    "| --- | ---: | ---: | ---: | ---: |"
  ];
  for (const file of report.files) {
    lines.push(`| \`${file.path.replaceAll("`", "\\`").replaceAll("|", "\\|")}\` | ${ratio(file.lines)} | ${ratio(file.statements)} | ${ratio(file.functions)} | ${ratio(file.branches)} |`);
  }
  if (report.warnings.length > 0) lines.push("", "## Warnings", "", ...report.warnings.map((warning) => `- ${warning}`));
  lines.push("");
  return lines.join("\n");
}

function changedLineNumbers(ranges: GitChangeSet["files"][number]["changedRanges"]): number[] {
  const result: number[] = [];
  for (const range of ranges) {
    for (let line = range.start; line <= range.end; line += 1) result.push(line);
  }
  return result;
}

function coveragePath(root: string, sourcePath: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedSource = path.resolve(root, sourcePath);
  const relative = path.relative(resolvedRoot, resolvedSource);
  return relative.startsWith("..") || path.isAbsolute(relative)
    ? path.normalize(sourcePath)
    : relative;
}

export function measureChangedLineCoverage(
  changes: GitChangeSet,
  report: CoverageReport
): ChangedLineCoverageReport {
  const byPath = new Map(report.files.map((file) => [coveragePath(changes.repositoryRoot, file.path), file]));
  const files: ChangedLineCoverageFile[] = changes.files.map((change) => {
    const changedLines = changedLineNumbers(change.changedRanges);
    const coverage = byPath.get(path.normalize(change.path));
    let executableChangedLines = 0;
    let coveredChangedLines = 0;
    let missedChangedLines = 0;
    let nonExecutableChangedLines = 0;
    let unmappedChangedLines = 0;
    const missedLines: number[] = [];
    const executableByLine = new Map(coverage?.executableLines.map((line) => [line.line, line.hits]) ?? []);
    for (const line of changedLines) {
      if (!coverage) {
        unmappedChangedLines += 1;
      } else if (!executableByLine.has(line)) {
        nonExecutableChangedLines += 1;
      } else {
        executableChangedLines += 1;
        if ((executableByLine.get(line) ?? 0) > 0) coveredChangedLines += 1;
        else {
          missedChangedLines += 1;
          missedLines.push(line);
        }
      }
    }
    return {
      path: change.path,
      status: change.status,
      changedLines: changedLines.length,
      executableChangedLines,
      coveredChangedLines,
      missedChangedLines,
      nonExecutableChangedLines,
      unmappedChangedLines,
      coveragePercent: executableChangedLines === 0 ? null : (coveredChangedLines / executableChangedLines) * 100,
      missedLines
    };
  });
  const summary = files.reduce((result, file) => {
    result.changedFiles += 1;
    result.changedLines += file.changedLines;
    result.executableChangedLines += file.executableChangedLines;
    result.coveredChangedLines += file.coveredChangedLines;
    result.missedChangedLines += file.missedChangedLines;
    result.nonExecutableChangedLines += file.nonExecutableChangedLines;
    result.unmappedChangedLines += file.unmappedChangedLines;
    if (file.executableChangedLines > 0) result.coveredFiles += file.missedChangedLines === 0 ? 1 : 0;
    if (file.executableChangedLines > 0 && file.missedChangedLines > 0) result.uncoveredFiles += 1;
    if (file.unmappedChangedLines > 0) result.filesWithoutCoverage += 1;
    return result;
  }, {
    changedFiles: 0,
    changedLines: 0,
    executableChangedLines: 0,
    coveredChangedLines: 0,
    missedChangedLines: 0,
    nonExecutableChangedLines: 0,
    unmappedChangedLines: 0,
    coveredFiles: 0,
    uncoveredFiles: 0,
    filesWithoutCoverage: 0
  });
  return {
    schemaVersion: "0.1.0",
    generatedAt: new Date().toISOString(),
    repository: { root: changes.repositoryRoot, base: changes.base, head: changes.head },
    summary: {
      ...summary,
      changedLineCoveragePercent: summary.executableChangedLines === 0
        ? null
        : (summary.coveredChangedLines / summary.executableChangedLines) * 100,
      overallLineCoveragePercent: report.totals.lines.found === 0
        ? null
        : (report.totals.lines.hit / report.totals.lines.found) * 100
    },
    files,
    warnings: [...report.warnings]
  };
}

export function renderChangedLineCoverageMarkdown(report: ChangedLineCoverageReport): string {
  const percent = report.summary.changedLineCoveragePercent === null
    ? "n/a"
    : `${report.summary.changedLineCoveragePercent.toFixed(1)}%`;
  const lines = [
    "# Changed-Line Coverage",
    "",
    `- Repository: \`${report.repository.root.replaceAll("`", "\\`")}\``,
    `- Comparison: ${report.repository.base && report.repository.head ? `\`${report.repository.base}...${report.repository.head}\`` : "working tree"}`,
    `- Changed-line coverage: ${percent} (${report.summary.coveredChangedLines}/${report.summary.executableChangedLines} executable lines)`,
    `- Unmapped changed lines: ${report.summary.unmappedChangedLines}`,
    "",
    "| File | Covered | Missed | Non-executable | Unmapped |",
    "| --- | ---: | ---: | ---: | ---: |"
  ];
  for (const file of report.files) {
    lines.push(`| \`${file.path.replaceAll("`", "\\`").replaceAll("|", "\\|")}\` | ${file.coveredChangedLines} | ${file.missedChangedLines} | ${file.nonExecutableChangedLines} | ${file.unmappedChangedLines} |`);
  }
  lines.push("");
  return lines.join("\n");
}
