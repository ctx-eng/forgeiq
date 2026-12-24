import type { ReviewSeverity } from "@forgeiq/contracts";
import type { SecurityFinding, SecuritySyncReport } from "./types.js";

const SEVERITY_ORDER: ReviewSeverity[] = ["critical", "high", "medium", "low", "info"];

function severityCounts(findings: SecurityFinding[]): Record<ReviewSeverity, number> {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 } as Record<ReviewSeverity, number>;
  for (const finding of findings) counts[finding.severity] += 1;
  return counts;
}

function escapeCell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

/** Renders a security sync report as a human-readable Markdown document. */
export function renderSecuritySyncMarkdown(report: SecuritySyncReport): string {
  const lines: string[] = [
    `# ForgeIQ Security Sync — ${report.repository}`,
    "",
    `- Generated: ${report.generatedAt}`,
    `- Findings observed: ${report.findings.length}`,
    `- Stale (not returned by provider): ${report.stale.length}`,
    "",
    "## Providers",
    "",
    "| Provider | Fetched | Created | Updated | Unchanged | Error |",
    "| --- | ---: | ---: | ---: | ---: | --- |"
  ];
  for (const provider of report.providers) {
    lines.push(
      `| ${provider.provider} | ${provider.fetched} | ${provider.created} | ${provider.updated} | ${provider.unchanged} | ${provider.error ? escapeCell(provider.error) : "—"} |`
    );
  }

  const counts = severityCounts(report.findings);
  lines.push(
    "",
    "## Severity summary",
    "",
    `- Total findings: ${report.summary.total}`,
    ...SEVERITY_ORDER.filter((severity) => counts[severity] > 0)
      .map((severity) => `- ${severity}: ${counts[severity]}`)
  );
  const categories = Object.entries(report.summary.byCategory).sort((a, b) => b[1] - a[1]);
  if (categories.length > 0) {
    lines.push("", "### By category", "");
    for (const [category, count] of categories) lines.push(`- ${category}: ${count}`);
  }
  const providers = Object.entries(report.summary.byProvider).sort((a, b) => b[1] - a[1]);
  if (providers.length > 0) {
    lines.push("", "### By provider", "");
    for (const [provider, count] of providers) lines.push(`- ${provider}: ${count}`);
  }
  if (report.gate) {
    lines.push(
      "",
      "## Policy gate",
      "",
      `- Threshold: ${report.gate.minSeverity} or higher`,
      `- Open violations: ${report.gate.openViolations}`,
      `- Result: ${report.gate.passed ? "PASSED" : "FAILED"}`
    );
  }

  if (report.trend) {
    const t = report.trend;
    lines.push(
      "",
      "## Trend (vs previous sync)",
      "",
      `- Previous sync: ${t.previousSyncAt ?? "none"}`,
      `- New findings: ${t.newFindings}`,
      `- Resolved: ${t.resolvedFindings}`,
      `- Reopened: ${t.reopenedFindings}`,
      `- Severity changes: ${t.severityChanges}`,
      "",
      "### Severity delta",
      "",
      ...SEVERITY_ORDER.filter((severity) => t.bySeverityDelta[severity] !== 0)
        .map((severity) => {
          const delta = t.bySeverityDelta[severity];
          const sign = delta > 0 ? "+" : delta < 0 ? "" : "";
          return `- ${severity}: ${sign}${delta}`;
        })
    );
    const statusDeltas = Object.entries(t.byStatusDelta).filter(([, delta]) => delta !== 0);
    if (statusDeltas.length > 0) {
      lines.push("", "### Status delta", "");
      for (const [status, delta] of statusDeltas) {
        const sign = delta > 0 ? "+" : delta < 0 ? "" : "";
        lines.push(`- ${status}: ${sign}${delta}`);
      }
    }
    lines.push("");
  }

  const actionable = report.findings.filter(
    (finding) => finding.status === "open" || finding.status === "triaged"
  );
  lines.push("", `## Findings (${actionable.length} open/triaged of ${report.findings.length} observed)`, "");
  if (report.findings.length === 0) {
    lines.push("No findings were returned by the configured providers.", "");
  } else {
    lines.push(
      "| Severity | Status | Provider | Category | Title | Location |",
      "| --- | --- | --- | --- | --- | --- |"
    );
    for (const finding of report.findings) {
      const location = finding.location
        ? `${finding.location.path}${finding.location.startLine ? `:${finding.location.startLine}` : ""}`
        : "—";
      lines.push(
        `| ${finding.severity} | ${finding.status} | ${finding.source.provider} | ${finding.category} | ${escapeCell(finding.title)} | ${escapeCell(location)} |`
      );
    }
    lines.push("");
  }

  if (report.stale.length > 0) {
    lines.push(
      "## Stale findings",
      "",
      "These findings were not returned by any synced provider. They are preserved for reconciliation and are not auto-dismissed.",
      "",
      "| Fingerprint | Status | Last seen |",
      "| --- | --- | --- |"
    );
    for (const stale of report.stale) {
      lines.push(`| \`${stale.fingerprint.slice(0, 16)}…\` | ${stale.status} | ${stale.lastSeenAt} |`);
    }
    lines.push("");
  }

  return `${lines.join("\n")}\n`;
}
