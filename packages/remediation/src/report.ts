import type { RemediationPipelineResult } from "./pipeline.js";
import type { RemediationJob, RemediationState } from "./types.js";

export interface RemediationBatchReport {
  generatedAt: string;
  repository: string;
  results: Array<{
    findingFingerprint: string;
    outcome: RemediationPipelineResult["outcome"];
    state: RemediationState;
    action?: string;
    rationale?: string;
    patchFiles?: string[];
    validationPassed?: boolean;
    reviewPassed?: boolean;
  }>;
  summary: {
    total: number;
    validated: number;
    escalated: number;
    failed: number;
  };
}

export function buildRemediationBatchReport(
  repository: string,
  results: RemediationPipelineResult[],
  now = new Date()
): RemediationBatchReport {
  return {
    generatedAt: now.toISOString(),
    repository,
    results: results.map((result) => ({
      findingFingerprint: result.job.findingFingerprint,
      outcome: result.outcome,
      state: result.job.state,
      ...(result.job.plan ? { action: result.job.plan.action, rationale: result.job.plan.rationale } : {}),
      ...(result.job.patch ? { patchFiles: result.job.patch.files.map((f) => f.path) } : {}),
      ...(result.job.validation ? { validationPassed: result.job.validation.passed } : {}),
      ...(result.job.review ? { reviewPassed: result.job.review.passed } : {})
    })),
    summary: {
      total: results.length,
      validated: results.filter((r) => r.outcome === "validated").length,
      escalated: results.filter((r) => r.outcome === "escalated").length,
      failed: results.filter((r) => r.outcome === "failed").length
    }
  };
}

export function jobToJson(job: RemediationJob): unknown {
  return job;
}

/** Renders remediation outcomes as Markdown. */
export function renderRemediationBatchMarkdown(report: RemediationBatchReport): string {
  const lines: string[] = [
    `# ForgeIQ Remediation — ${report.repository}`,
    "",
    `- Generated: ${report.generatedAt}`,
    `- Findings processed: ${report.summary.total}`,
    `- Validated: ${report.summary.validated}`,
    `- Escalated: ${report.summary.escalated}`,
    `- Failed: ${report.summary.failed}`,
    "",
    "| Outcome | State | Action | Files | Finding |",
    "| --- | --- | --- | --- | --- |"
  ];
  for (const result of report.results) {
    lines.push(
      `| ${result.outcome} | ${result.state} | ${result.action ?? "—"} | ${(result.patchFiles ?? []).join(", ") || "—"} | \`${result.findingFingerprint.slice(0, 12)}…\` |`
    );
  }
  lines.push(
    "",
    "Validated patches require explicit human approval before any branch or pull request is created. ForgeIQ never merges its own remediation."
  );
  return `${lines.join("\n")}\n`;
}
