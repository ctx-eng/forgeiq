import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import { ReviewStatusBadge, RiskBadge, ToneBadge } from "@/components/shared/badges";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { formatCompact, formatDuration, formatNumber } from "@/lib/format";
import type { Severity } from "@/lib/forgeiq-api/types";

export const metadata: Metadata = { title: "Reviews" };

const SEVERITY_BAR: { severity: Severity; className: string }[] = [
  { severity: "critical", className: "bg-critical" },
  { severity: "high", className: "bg-warning" },
  { severity: "medium", className: "bg-primary" },
  { severity: "low", className: "bg-muted-foreground/60" },
];

export default async function ReviewsPage() {
  const reviewRuns = await getForgeIQApi().listReviewRuns();

  const completed = reviewRuns.filter((run) => run.status === "completed");
  const running = reviewRuns.filter((run) => run.status === "running");
  const skipped = reviewRuns.filter((run) => run.status === "skipped");
  const avgDuration = completed.length > 0 ? Math.round(completed.reduce((total, run) => total + run.durationMs, 0) / completed.length) : 0;
  const totalFindings = reviewRuns.reduce((total, run) => total + run.findings, 0);
  const totalTokens = reviewRuns.reduce((total, run) => total + run.inputTokens + run.outputTokens, 0);
  const avgConfidence =
    completed.length > 0 ? Math.round((completed.reduce((total, run) => total + run.confidence, 0) / completed.length) * 100) : 0;

  const stats = [
    { label: "Review runs", value: reviewRuns.length, hint: `${completed.length} completed · ${running.length} running · ${skipped.length} skipped` },
    { label: "Average duration", value: avgDuration > 0 ? formatDuration(avgDuration) : "—", hint: "Completed runs only" },
    { label: "Findings reported", value: totalFindings, hint: "Across all review runs in the snapshot" },
    { label: "Average confidence", value: avgConfidence > 0 ? `${avgConfidence}%` : "—", hint: "Completed runs only" },
    { label: "Model tokens", value: formatCompact(totalTokens), hint: `${formatNumber(totalTokens)} input + output tokens` },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Code"
        title="Reviews"
        description="Every AI review run across connected pull requests: specialist completion, findings by severity, confidence, duration, and token usage."
        meta={
          <>
            <DemoBadge />
            <span>{reviewRuns.length} review runs in the demo snapshot</span>
          </>
        }
      />
      <DemoNotice compact />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {stats.map((stat) => (
          <Card key={stat.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className="text-2xl font-semibold tabular-nums">{stat.value}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{stat.hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="w-full overflow-x-auto">
          <Table className="min-w-[960px]">
            <TableHeader>
              <TableRow>
                <TableHead>Pull request</TableHead>
                <TableHead className="hidden lg:table-cell">Repository</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Specialists</TableHead>
                <TableHead>Findings</TableHead>
                <TableHead className="hidden sm:table-cell">Confidence</TableHead>
                <TableHead className="hidden md:table-cell">Duration</TableHead>
                <TableHead className="hidden xl:table-cell text-right">Tokens</TableHead>
                <TableHead className="text-right">Started</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reviewRuns.map((run) => (
                <TableRow key={run.id}>
                  <TableCell className="max-w-[22rem] whitespace-normal">
                    <Link
                      href={`/app/pull-requests/${run.pullRequestId}`}
                      className="line-clamp-2 text-sm font-medium hover:text-primary hover:underline"
                    >
                      <span className="font-mono text-[11px] text-muted-foreground">#{run.pullRequestNumber}</span>{" "}
                      {run.title}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <RiskBadge level={run.mergeRisk} />
                      <span className="text-[11px] text-muted-foreground">by {run.author}</span>
                    </div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">
                    {run.repositoryFullName.split("/")[1]}
                  </TableCell>
                  <TableCell>
                    <ReviewStatusBadge status={run.status} />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <span className="text-xs tabular-nums">
                        {run.specialistsCompleted}/{run.specialistsTotal} completed
                      </span>
                      <span className="flex gap-0.5" aria-hidden>
                        {Array.from({ length: run.specialistsTotal }).map((_, index) => (
                          <span
                            key={index}
                            className={
                              index < run.specialistsCompleted
                                ? "h-1 w-4 rounded-full bg-primary"
                                : run.status === "running" && index === run.specialistsCompleted
                                  ? "h-1 w-4 animate-pulse rounded-full bg-primary/50"
                                  : "h-1 w-4 rounded-full bg-muted"
                            }
                          />
                        ))}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-medium tabular-nums">
                        {run.findings} finding{run.findings === 1 ? "" : "s"}
                      </span>
                      {run.findings > 0 ? (
                        <span className="flex items-center gap-1.5">
                          {SEVERITY_BAR.map((entry) =>
                            run.findingsBySeverity[entry.severity] > 0 ? (
                              <span key={entry.severity} className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                <span className={`size-1.5 rounded-full ${entry.className}`} aria-hidden />
                                {run.findingsBySeverity[entry.severity]} {entry.severity}
                              </span>
                            ) : null
                          )}
                        </span>
                      ) : (
                        <ToneBadge tone="success">Clean</ToneBadge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell text-xs tabular-nums text-muted-foreground">
                    {run.confidence > 0 ? `${Math.round(run.confidence * 100)}%` : "—"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-xs tabular-nums text-muted-foreground">
                    {run.status === "skipped" || run.status === "queued" ? "—" : formatDuration(run.durationMs)}
                  </TableCell>
                  <TableCell className="hidden xl:table-cell text-right text-xs tabular-nums text-muted-foreground">
                    {run.inputTokens + run.outputTokens > 0
                      ? formatCompact(run.inputTokens + run.outputTokens)
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right text-xs whitespace-nowrap text-muted-foreground">
                    <TimeAgo iso={run.startedAt} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
