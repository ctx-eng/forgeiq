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
