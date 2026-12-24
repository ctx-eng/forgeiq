import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DemoBadge, DemoNotice, PageHeader, SectionHeading } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import { RemediationStateBadge } from "@/components/shared/badges";
import { ReviewTimeChart, ReviewVolumeChart } from "@/components/analytics/charts";
import { RemediationTrendChart } from "@/components/dashboard/dashboard-charts";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { formatMinutes, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Engineering Metrics" };

const SEVERITY_BAR = [
  { key: "critical" as const, label: "Critical", className: "bg-critical" },
  { key: "high" as const, label: "High", className: "bg-warning" },
  { key: "medium" as const, label: "Medium", className: "bg-primary" },
  { key: "low" as const, label: "Low", className: "bg-muted-foreground/60" },
];

export default async function EngineeringMetricsPage() {
  const metrics = await getForgeIQApi().getEngineeringMetrics();
  const { totals, ai } = metrics;

  const kpis = [
    { label: "Total reviews", value: formatNumber(totals.reviews), hint: "Last 30 days across all repositories" },
    { label: "Average review time", value: formatMinutes(totals.avgReviewTimeMs), hint: "Completed AI reviews" },
    { label: "Findings per review", value: totals.findingsPerReview.toFixed(1), hint: "AI + deterministic findings" },
    { label: "Repeated findings", value: String(totals.repeatedFindings), hint: "Seen in more than one review" },
    { label: "Remediation completion", value: `${totals.remediationCompletionRate}%`, hint: "Published ÷ (published + failed + rejected)" },
    { label: "Fix PRs published", value: String(totals.fixPrsPublished), hint: "Draft PRs opened after approval" },
  ];

  const maxSeverity = Math.max(1, ...metrics.findingsBySeverity.map((entry) => entry.count));
  const maxCategory = Math.max(1, ...metrics.findingsByCategory.map((entry) => entry.count));
  const maxOutcome = Math.max(1, ...metrics.remediationOutcomes.map((entry) => entry.count));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Analytics"
        title="Engineering metrics"
        description="Review throughput, finding distribution, repeat findings, remediation completion, and AI usage telemetry."
        meta={
          <>
            <DemoBadge />
            <span>Aggregates computed from typed review, finding, and remediation records in the demo provider</span>
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/analytics/ai-usage">
                AI usage
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/analytics/audit">Audit logs</Link>
            </Button>
          </>
        }
      />
      <DemoNotice compact />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{kpi.label}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className="text-2xl font-semibold tabular-nums">{kpi.value}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{kpi.hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <SectionHeading
              title="Review volume and findings"
              description="Daily reviews completed and findings reported over the last 30 days"
            />
          </CardHeader>
          <CardContent>
            <ReviewVolumeChart data={metrics.reviewVolume} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading title="Average review time" description="Minutes per completed review, last 14 days" />
          </CardHeader>
          <CardContent>
            <ReviewTimeChart data={metrics.avgReviewTime} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <SectionHeading title="Finding distribution" description="Open security findings by severity" />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {SEVERITY_BAR.map((entry) => {
                const count = metrics.findingsBySeverity.find((item) => item.severity === entry.key)?.count ?? 0;
                return (
                  <li key={entry.key} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span>{entry.label}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div className={cn("h-full rounded-full", entry.className)} style={{ width: `${Math.max(count > 0 ? 6 : 0, (count / maxSeverity) * 100)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading title="Findings by category" description="Where open findings originate" />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {metrics.findingsByCategory.map((entry) => (
                <li key={entry.category} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>{entry.category}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{entry.count}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary/80" style={{ width: `${Math.max(6, (entry.count / maxCategory) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading title="Remediation outcomes" description="Job states across all remediation work" />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2.5">
              {metrics.remediationOutcomes.map((entry) => (
                <li key={entry.state} className="flex items-center gap-2">
                  <div className="w-32 shrink-0">
                    <RemediationStateBadge state={entry.state} />
                  </div>
                  <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(6, (entry.count / maxOutcome) * 100)}%` }} />
                  </div>
                  <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{entry.count}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <SectionHeading
              title="Repeated findings"
              description="Same fingerprint reported across multiple reviews — candidates for a systemic fix"
            />
          </CardHeader>
          <CardContent>
            <div className="w-full overflow-x-auto">
              <Table className="min-w-[520px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Finding</TableHead>
                    <TableHead>Repository</TableHead>
                    <TableHead className="text-right">Occurrences</TableHead>
                    <TableHead className="text-right">Last seen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {metrics.repeatedFindings.map((entry) => (
                    <TableRow key={entry.fingerprint}>
                      <TableCell className="max-w-[16rem] whitespace-normal">
                        <span className="line-clamp-2 text-sm font-medium">{entry.title}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">{entry.fingerprint.slice(0, 12)}</span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{entry.repository.split("/")[1]}</TableCell>
                      <TableCell className="text-right text-sm font-semibold tabular-nums">{entry.occurrences}</TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        <TimeAgo iso={entry.lastSeenAt} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading
              title="Remediation success trends"
              description="Validated patches and published fix PRs per week, last 8 weeks"
            />
          </CardHeader>
          <CardContent>
            <RemediationTrendChart data={metrics.remediationTrend} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <SectionHeading
            title="AI usage snapshot"
            description="Model calls and tokens consumed across review specialists"
            action={
              <Button variant="ghost" size="xs" asChild>
                <Link href="/app/analytics/ai-usage">
                  Open AI usage
                  <ArrowRightIcon data-icon="inline-end" aria-hidden />
                </Link>
              </Button>
            }
          />
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Model calls", value: formatNumber(ai.totals.calls), hint: "All specialists" },
            { label: "Input tokens", value: formatNumber(ai.totals.inputTokens), hint: "Prompt + context tokens" },
            { label: "Output tokens", value: formatNumber(ai.totals.outputTokens), hint: "Findings + rationale" },
            { label: "Average latency", value: `${formatNumber(ai.totals.avgLatencyMs)} ms`, hint: "Per provider call" },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg border bg-background/60 p-3">
              <div className="text-xs text-muted-foreground">{stat.label}</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">{stat.value}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">{stat.hint}</div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
