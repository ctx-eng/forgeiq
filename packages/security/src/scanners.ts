import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ReviewSeverity } from "@forgeiq/contracts";
import { computeSecurityFindingFingerprint } from "./fingerprint.js";
import type { SecurityFinding } from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Contract for deterministic quality/security scanner adapters.
 *
 * Adapters parse tool-native output (never execute the tool) into normalized
 * SecurityFindings. AI interpretation happens downstream — adapters must stay
 * deterministic so findings are reproducible across runs.
 */
export interface QualityScannerAdapter {
  readonly name: string;
  /** Parses raw tool output text/JSON into findings for a repository. */
  parse(output: string, context: { repository: string; now?: Date }): SecurityFinding[];
}

function makeFinding(options: {
  repository: string;
  provider: string;
  ruleId: string;
  filePath: string;
  startLine?: number;
  endLine?: number;
  severity: ReviewSeverity;
  title: string;
  message: string;
  now: Date;
  references?: string[];
}): SecurityFinding {
  const nowIso = options.now.toISOString();
  const fingerprint = computeSecurityFindingFingerprint({
    repository: options.repository,
    provider: options.provider,
    ruleId: options.ruleId,
    path: options.filePath,
    ...(options.startLine !== undefined ? { startLine: options.startLine } : {})
  });
  return {
    id: `${options.provider}:${options.repository}:${options.ruleId}:${options.filePath}:${options.startLine ?? 0}`.slice(0, 200),
    fingerprint,
    repository: options.repository,
    commitSha: null,
    category: "code-quality",
    source: { provider: options.provider },
    severity: options.severity,
    confidence: 0.85,
    title: options.title,
    description: options.message,
    location: {
      path: options.filePath,
      ...(options.startLine !== undefined ? { startLine: options.startLine } : {}),
      ...(options.endLine !== undefined ? { endLine: options.endLine } : {})
    },
    evidence: {
      ruleId: options.ruleId,
      references: options.references ?? []
    },
    status: "open",
    createdAt: nowIso,
    updatedAt: nowIso,
    lastSeenAt: nowIso
  };
}

// ---------------------------------------------------------------------------
// ESLint JSON adapter (`eslint -f json` output)
// ---------------------------------------------------------------------------

function mapEslintSeverity(value: unknown): ReviewSeverity {
  // ESLint: 2 = error, 1 = warning.
  return value === 2 ? "high" : value === 1 ? "medium" : "low";
}

/** Parses `eslint -f json` output into code-quality findings. */
export const eslintJsonAdapter: QualityScannerAdapter = {
  name: "eslint",
  parse(output: string, context: { repository: string; now?: Date }): SecurityFinding[] {
    const now = context.now ?? new Date();
    let documents: unknown;
    try {
      documents = JSON.parse(output);
    } catch {
      throw new Error("ESLint adapter requires valid JSON output (run with -f json).");
    }
    if (!Array.isArray(documents)) {
      throw new Error("ESLint JSON output must be an array of file result objects.");
    }
    const findings: SecurityFinding[] = [];
    for (const fileResult of documents) {
      if (!isRecord(fileResult) || !Array.isArray(fileResult.messages)) continue;
      const filePath = typeof fileResult.filePath === "string" ? fileResult.filePath : null;
      if (!filePath) continue;
      const relativePath = path.isAbsolute(filePath) ? filePath : filePath;
      for (const message of fileResult.messages) {
        if (!isRecord(message)) continue;
        const ruleId = typeof message.ruleId === "string" && message.ruleId.length > 0
          ? message.ruleId
          : typeof message.ruleId === "string"
            ? "eslint/parse-error"
            : null;
        if (ruleId === null) continue; // fatal parse messages carry ruleId: null
        const line = typeof message.line === "number" && Number.isSafeInteger(message.line) ? message.line : undefined;
        const endLine = typeof message.endLine === "number" && Number.isSafeInteger(message.endLine) ? message.endLine : undefined;
        const text = typeof message.message === "string" ? message.message : "ESLint finding";
        findings.push(makeFinding({
          repository: context.repository,
          provider: this.name,
          ruleId,
          filePath: relativePath,
          ...(line !== undefined ? { startLine: line } : {}),
          ...(endLine !== undefined ? { endLine } : {}),
          severity: mapEslintSeverity(message.severity),
          title: `ESLint: ${ruleId}`,
          message: text,
          now
        }));
      }
    }
    return findings;
  }
};

/** Reads ESLint JSON report files from disk. */
export async function ingestScannerReportFiles(
  adapter: QualityScannerAdapter,
  files: string[],
  context: { repository: string; now?: Date }
): Promise<SecurityFinding[]> {
  const findings: SecurityFinding[] = [];
  for (const file of files) {
    const output = await readFile(file, "utf8");
    findings.push(...adapter.parse(output, context));
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Ruff JSON adapter (`ruff check --output-format json`)
// ---------------------------------------------------------------------------

function mapRuffSeverity(value: unknown): ReviewSeverity {
  // Ruff: "ERROR" → high, "WARNING" → medium.
  return value === "ERROR" ? "high" : value === "WARNING" ? "medium" : "low";
}

/** Parses `ruff check --output-format json` output into code-quality findings. */
export const ruffJsonAdapter: QualityScannerAdapter = {
  name: "ruff",
  parse(output: string, context: { repository: string; now?: Date }): SecurityFinding[] {
    const now = context.now ?? new Date();
    let documents: unknown;
    try {
      documents = JSON.parse(output);
    } catch {
      throw new Error("Ruff adapter requires valid JSON output (run with --output-format json).");
    }
    if (!Array.isArray(documents)) {
      throw new Error("Ruff JSON output must be an array of violation objects.");
    }
    const findings: SecurityFinding[] = [];
    for (const violation of documents) {
      if (!isRecord(violation)) continue;
      const filePath =
        typeof violation.filename === "string" ? violation.filename : typeof violation.path === "string" ? violation.path : null;
      if (!filePath) continue;
      const ruleId =
        typeof violation.rule === "string" && violation.rule.length > 0
          ? violation.rule
          : typeof violation.code === "string" && violation.code.length > 0
            ? violation.code
            : "ruff/unknown";
      const location = violation.location;
      const endLocation = violation.end_location;
      const startLine = isRecord(location) && typeof location.row === "number" ? location.row : undefined;
      const endLine = isRecord(endLocation) && typeof endLocation.row === "number" ? endLocation.row : undefined;
      const message = typeof violation.message === "string" ? violation.message : "Ruff finding";
      findings.push(makeFinding({
        repository: context.repository,
        provider: this.name,
        ruleId,
        filePath,
        ...(startLine !== undefined ? { startLine } : {}),
        ...(endLine !== undefined ? { endLine } : {}),
        severity: mapRuffSeverity(violation.severity),
        title: `Ruff: ${ruleId}`,
        message,
        now
      }));
    }
    return findings;
  }
};

// ---------------------------------------------------------------------------
// Clippy JSON adapter (`cargo clippy --message-format json`)
// ---------------------------------------------------------------------------

function mapClippyLevel(value: unknown): ReviewSeverity {
  // Clippy: "error" → high, "warning" → medium, "note" → low.
  return value === "error" ? "high" : value === "warning" ? "medium" : value === "note" ? "low" : "low";
}

/** Parses `cargo clippy --message-format json` output into code-quality findings. */
export const clippyJsonAdapter: QualityScannerAdapter = {
  name: "clippy",
  parse(output: string, context: { repository: string; now?: Date }): SecurityFinding[] {
    const now = context.now ?? new Date();
    let messages: unknown;
    try {
      messages = JSON.parse(output);
    } catch {
      throw new Error("Clippy adapter requires valid JSON output (run with --message-format json).");
    }
    if (!Array.isArray(messages)) {
      throw new Error("Clippy JSON output must be an array of compiler messages.");
    }
    const findings: SecurityFinding[] = [];
    for (const item of messages) {
      if (!isRecord(item)) continue;
      const message = item["message"];
      if (!isRecord(message)) continue;
      const level = message["level"];
      const ruleId =
        isRecord(message["code"]) && typeof message["code"]["code"] === "string" && message["code"]["code"].length > 0
          ? message["code"]["code"]
          : "clippy/unknown";
      const spans = message["spans"];
      let filePath: string | null = null;
      let startLine: number | undefined;
      let endLine: number | undefined;
      if (Array.isArray(spans) && spans.length > 0) {
        const first = spans[0];
        if (isRecord(first)) {
          filePath = typeof first["file_name"] === "string" ? first["file_name"] : null;
          startLine = typeof first["line_start"] === "number" ? first["line_start"] : undefined;
          endLine = typeof first["line_end"] === "number" ? first["line_end"] : undefined;
        }
      }
      if (!filePath) continue;
      const text = typeof message["message"] === "string" ? message["message"] : "Clippy finding";
      findings.push(makeFinding({
        repository: context.repository,
        provider: this.name,
        ruleId,
        filePath,
        ...(startLine !== undefined ? { startLine } : {}),
        ...(endLine !== undefined ? { endLine } : {}),
        severity: mapClippyLevel(level),
        title: `Clippy: ${ruleId}`,
        message: text,
        now
      }));
    }
    return findings;
  }
};

// ---------------------------------------------------------------------------
// go vet JSON adapter (`go vet -json`)
// ---------------------------------------------------------------------------

/** Parses `go vet -json` output into code-quality findings. */
export const goVetJsonAdapter: QualityScannerAdapter = {
  name: "go vet",
  parse(output: string, context: { repository: string; now?: Date }): SecurityFinding[] {
    const now = context.now ?? new Date();
    let reports: unknown;
    try {
      reports = JSON.parse(output);
    } catch {
      throw new Error("go vet adapter requires valid JSON output (run with -json).");
    }
    if (!Array.isArray(reports)) {
      throw new Error("go vet JSON output must be an array of diagnostic reports.");
    }
    const findings: SecurityFinding[] = [];
    for (const report of reports) {
      if (!isRecord(report)) continue;
      const filePath = typeof report.File === "string" ? report.File : null;
      if (!filePath) continue;
      const ruleId =
        typeof report.Code === "string" && report.Code.length > 0
          ? report.Code
          : typeof report.ErrorCategory === "string" && report.ErrorCategory.length > 0
            ? report.ErrorCategory
            : "govet/unknown";
      const pos = typeof report.Pos === "string" ? report.Pos : "";
      // Pos format: "file:line:col" — line/col are already on the report too.
      const startLine = typeof report.Line === "number" ? report.Line : undefined;
      const endLine = typeof report.EndLine === "number" ? report.EndLine : undefined;
      const message = typeof report.Message === "string" ? report.Message : "go vet finding";
      findings.push(makeFinding({
        repository: context.repository,
        provider: this.name,
        ruleId,
        filePath,
        ...(startLine !== undefined ? { startLine } : {}),
        ...(endLine !== undefined ? { endLine } : {}),
        severity: "medium",
        title: `go vet: ${ruleId}`,
        message,
        now,
        references: pos ? [pos] : []
      }));
    }
    return findings;
  }
};

// ---------------------------------------------------------------------------
// Semgrep JSON adapter (`semgrep --json`)
// ---------------------------------------------------------------------------

function mapSemgrepSeverity(value: unknown): ReviewSeverity {
  // Semgrep: "ERROR" → high, "WARNING" → medium, "INFO" → low.
  return value === "ERROR" ? "high" : value === "WARNING" ? "medium" : value === "INFO" ? "low" : "low";
}

/** Parses `semgrep --json` output into code-quality findings. */
export const semgrepJsonAdapter: QualityScannerAdapter = {
  name: "semgrep",
  parse(output: string, context: { repository: string; now?: Date }): SecurityFinding[] {
    const now = context.now ?? new Date();
    let document: unknown;
    try {
      document = JSON.parse(output);
    } catch {
      throw new Error("Semgrep adapter requires valid JSON output (run with --json).");
    }
    if (!isRecord(document)) {
      throw new Error("Semgrep JSON output must be an object with a results array.");
    }
    const results = document["results"];
    if (!Array.isArray(results)) {
      throw new Error("Semgrep JSON output must contain a results array.");
    }
    const findings: SecurityFinding[] = [];
    for (const result of results) {
      if (!isRecord(result)) continue;
      const ruleId =
        typeof result.check_id === "string" && result.check_id.length > 0
          ? result.check_id
          : "semgrep/unknown";
      const filePath = typeof result.path === "string" ? result.path : null;
      if (!filePath) continue;
      const start = isRecord(result.start) ? result.start : {};
      const end = isRecord(result.end) ? result.end : {};
      const startLine = typeof start.line === "number" ? start.line : undefined;
      const endLine = typeof end.line === "number" ? end.line : undefined;
      const extra = isRecord(result.extra) ? result.extra : {};
      const message = typeof extra.message === "string" ? extra.message : "Semgrep finding";
      findings.push(makeFinding({
        repository: context.repository,
        provider: this.name,
        ruleId,
        filePath,
        ...(startLine !== undefined ? { startLine } : {}),
        ...(endLine !== undefined ? { endLine } : {}),
        severity: mapSemgrepSeverity(extra.severity),
        title: `Semgrep: ${ruleId}`,
        message,
        now
      }));
    }
    return findings;
  }
};
