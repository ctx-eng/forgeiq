import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRightIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  ShieldHalfIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, DemoBadge, DemoNotice, SectionHeading } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import { FindingStatusBadge, SeverityBadge, ToneBadge } from "@/components/shared/badges";
import { SecurityTrendChart, SecurityTrendLegend } from "@/components/security/security-charts";
import { SyncAlertsButton } from "@/components/security/sync-alerts-button";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import type { Severity } from "@/lib/forgeiq-api/types";
import { SECURITY_CATEGORY_LABELS, SEVERITY_RANK } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Security Overview" };

const SEVERITY_CARD: { severity: Severity; label: string; hint: string; bar: string }[] = [
  { severity: "critical", label: "Critical", hint: "Requires immediate triage", bar: "bg-critical" },
  { severity: "high", label: "High", hint: "Fix in the current sprint", bar: "bg-warning" },
  { severity: "medium", label: "Medium", hint: "Track with remediation", bar: "bg-primary" },
  { severity: "low", label: "Low", hint: "Address when touching the area", bar: "bg-muted-foreground/50" },
];

export default async function SecurityOverviewPage() {
  const api = getForgeIQApi();
  const [overview, findings, repositories, policy] = await Promise.all([
    api.getSecurityOverview(),
    api.listSecurityFindings(),
    api.getRepositories(),
    api.getSecurityPolicy(),
  ]);

  const openFindings = findings.filter((finding) => ["open", "triaged", "fix-proposed", "fix-validated", "pr-open"].includes(finding.status));
  const topFindings = [...openFindings]
    .sort((a, b) => (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0) || (a.lastSeenAt < b.lastSeenAt ? 1 : -1))
    .slice(0, 6);
  const providerTotal = Math.max(1, ...overview.providerCounts.map((provider) => provider.count));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Security"
        title="Security intelligence center"
        description="Continuous posture across Dependabot, code scanning, secret scanning, SARIF ingestion, local scanners, and malware feeds."
        meta={
          <>
            <DemoBadge />
            <span>
              {overview.totalFindings} findings tracked · {overview.openFindings} open · last sync <TimeAgo iso={overview.lastSyncAt} />
            </span>
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/security/findings">All findings</Link>
            </Button>
            <SyncAlertsButton />
          </>
        }
      />

      <DemoNotice compact>
        Demo data — providers are not connected in this environment. Findings come from normalized fixtures shaped like
        the ForgeIQ <span className="font-mono">SecurityFinding</span> store; sync actions do not contact GitHub.
      </DemoNotice>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {SEVERITY_CARD.map((card) => (
          <Link
            key={card.severity}
            href={`/app/security/findings?severity=${card.severity}`}
            className="group rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Card className="h-full gap-2 py-4 transition-shadow group-hover:ring-primary/30">
              <CardHeader className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">{card.label} findings</span>
                <span className={cn("mt-1 size-2 rounded-full", card.bar)} aria-hidden />
              </CardHeader>
              <CardContent className="flex flex-col gap-1">
                <span className="text-2xl font-semibold tabular-nums">{overview.severityCounts[card.severity]}</span>
                <span className="text-xs text-muted-foreground">{card.hint}</span>
              </CardContent>
            </Card>
          </Link>
        ))}
        <Link href="/app/settings/policies/security" className="group rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Card className="h-full gap-2 py-4 transition-shadow group-hover:ring-primary/30">
            <CardHeader className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Security gate</span>
              <ShieldHalfIcon className="size-4 text-muted-foreground" aria-hidden />
            </CardHeader>
            <CardContent className="flex flex-col gap-1.5">
              <ToneBadge tone={overview.gate.passed ? "success" : "critical"} dot>
                {overview.gate.passed ? "Gate passing" : "Gate not passing"}
              </ToneBadge>
              <span className="text-xs text-muted-foreground">
                {overview.gate.openViolations} open at or above{" "}
                <span className="font-medium text-foreground">{policy.gateSeverity}</span>
              </span>
            </CardContent>
          </Card>
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <SectionHeading
              title="Security findings over time"
              description="Open findings by severity, last 30 days"
              action={<SecurityTrendLegend />}
            />
          </CardHeader>
          <CardContent>
            <SecurityTrendChart data={overview.trend} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <SectionHeading title="Findings by provider" description="Total tracked and still open per source" />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {overview.providerCounts.map((provider) => (
                <li key={provider.provider} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">{provider.label}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {provider.open} open / {provider.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/80"
                      style={{ width: `${Math.max(6, (provider.count / providerTotal) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <SectionHeading title="Repository posture" description="Open findings by severity for each repository" />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2.5">
              {overview.repositoryCounts.map((entry) => {
                const repo = repositories.find((candidate) => candidate.fullName === entry.repository);
                return (
                  <li key={entry.repository} className="rounded-lg border bg-background/60 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/app/repositories/${repo?.id ?? "repo-forgeiq"}`}
                        className="truncate text-sm font-medium hover:text-primary hover:underline"
                      >
                        {entry.repository.split("/")[1]}
                      </Link>
                      <span className="text-xs text-muted-foreground tabular-nums">{entry.open} open</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {entry.critical > 0 ? <span className="tone tone-critical rounded-full border px-1.5 py-0.5 text-[10px]">{entry.critical} critical</span> : null}
                      {entry.high > 0 ? <span className="tone tone-high rounded-full border px-1.5 py-0.5 text-[10px]">{entry.high} high</span> : null}
                      {entry.medium > 0 ? <span className="tone tone-medium rounded-full border px-1.5 py-0.5 text-[10px]">{entry.medium} medium</span> : null}
                      {entry.low > 0 ? <span className="tone tone-low rounded-full border px-1.5 py-0.5 text-[10px]">{entry.low} low</span> : null}
                      {entry.open === 0 ? <span className="text-[11px] text-muted-foreground">No open findings</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <SectionHeading
              title="Security alert activity"
              description="Recent provider syncs and ingestion runs"
              action={
                <Button variant="ghost" size="xs" asChild>
                  <Link href="/app/settings/github">
                    Sync settings
                    <ArrowRightIcon data-icon="inline-end" aria-hidden />
                  </Link>
                </Button>
              }
            />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-0">
              {overview.activity.map((event, index) => (
                <li key={event.id} className="flex items-start gap-3 border-b py-2.5 last:border-b-0 last:pb-0 first:pt-0">
                  <span
                    className={cn(
                      "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                      event.outcome === "synced" && "bg-success/12 text-success",
                      event.outcome === "skipped" && "bg-muted text-muted-foreground",
                      event.outcome === "failed" && "bg-critical/12 text-critical"
                    )}
                  >
                    {event.outcome === "failed" ? (
                      <ShieldAlertIcon className="size-3.5" aria-hidden />
                    ) : event.outcome === "synced" ? (
                      <ShieldCheckIcon className="size-3.5" aria-hidden />
                    ) : (
                      <RefreshCwIcon className="size-3.5" aria-hidden />
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-medium">{event.repository.split("/")[1]}</span>
                      <span className="text-muted-foreground">{event.provider}</span>
                      <ToneBadge tone={event.outcome === "synced" ? "success" : event.outcome === "failed" ? "critical" : "neutral"}>
                        {event.outcome}
                      </ToneBadge>
                      <TimeAgo iso={event.at} className="ml-auto text-[11px] text-muted-foreground" />
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">{event.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Highest-risk open findings"
            description="Open findings ordered by severity, then most recently observed"
            action={
              <Button variant="ghost" size="xs" asChild>
                <Link href="/app/security/findings">
                  Open findings table
                  <ArrowRightIcon data-icon="inline-end" aria-hidden />
                </Link>
              </Button>
            }
          />
        </CardHeader>
        <CardContent>
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Severity</TableHead>
                  <TableHead>Finding</TableHead>
                  <TableHead className="hidden md:table-cell">Repository</TableHead>
                  <TableHead className="hidden sm:table-cell">Source</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Last seen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {topFindings.map((finding) => (
                  <TableRow key={finding.id}>
                    <TableCell>
                      <SeverityBadge severity={finding.severity} />
                    </TableCell>
                    <TableCell className="max-w-[22rem] whitespace-normal">
                      <Link
                        href={`/app/security/findings?finding=${finding.id}`}
                        className="line-clamp-1 text-sm font-medium hover:text-primary hover:underline"
                      >
                        {finding.title}
                      </Link>
                      <div className="text-[11px] text-muted-foreground">
                        {SECURITY_CATEGORY_LABELS[finding.category]}
                        {finding.location?.packageName ? ` · ${finding.location.packageName}` : ""}
                        {finding.location?.path ? ` · ${finding.location.path}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">
                      {finding.repository}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-xs text-muted-foreground">
                      {finding.source.label}
                    </TableCell>
                    <TableCell>
                      <FindingStatusBadge status={finding.status} />
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground">
                      <TimeAgo iso={finding.lastSeenAt} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
