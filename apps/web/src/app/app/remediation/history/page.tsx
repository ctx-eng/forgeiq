import type { Metadata } from "next";
import Link from "next/link";
import { HistoryIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import { RemediationStateBadge, SeverityBadge } from "@/components/shared/badges";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Remediation History" };

export default async function RemediationHistoryPage() {
  const jobs = await getForgeIQApi().listRemediationJobs();
  const terminal = jobs
    .filter((job) => ["published", "failed", "rejected", "escalated"].includes(job.state))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

  const published = terminal.filter((job) => job.state === "published");
  const merged = published.filter((job) => job.publication?.mergedAt);
  const failed = terminal.filter((job) => job.state === "failed");
  const rejected = terminal.filter((job) => job.state === "rejected");
  const escalated = terminal.filter((job) => job.state === "escalated");
  const attempted = published.length + failed.length + rejected.length;
  const completionRate = attempted > 0 ? Math.round((published.length / attempted) * 100) : 0;

  const stats = [
    { label: "Published fix PRs", value: published.length, hint: `${merged.length} merged and tracked` },
    { label: "Completion rate", value: `${completionRate}%`, hint: "Published ÷ (published + failed + rejected)" },
    { label: "Failed validation", value: failed.length, hint: "Retried until the attempt limit" },
    { label: "Rejected patches", value: rejected.length, hint: "Includes stale base commits" },
    { label: "Escalated for humans", value: escalated.length, hint: "Malware — never auto-patched" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Remediation"
        title="Remediation history"
        description="Terminal remediation outcomes: published fix PRs, validation failures, rejected patches, and escalations."
        meta={
          <>
            <DemoBadge />
            <span>
              {terminal.length} completed jobs of {jobs.length} total
            </span>
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/remediation">Fix queue</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/remediation/pull-requests">Fix PRs</Link>
            </Button>
          </>
        }
      />
      <DemoNotice compact />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {stats.map((stat) => (
          <Card key={stat.label} className="gap-2 py-4">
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
          <Table className="min-w-[880px]">
            <TableHeader>
              <TableRow>
                <TableHead>Job</TableHead>
                <TableHead>Finding</TableHead>
                <TableHead className="hidden md:table-cell">Repository</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead className="hidden lg:table-cell">Recorded by</TableHead>
                <TableHead className="hidden sm:table-cell">Fix PR</TableHead>
                <TableHead className="text-right">Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {terminal.map((job) => {
                const lastEntry = job.history[job.history.length - 1];
                const successChecks = job.validation?.checks.filter((check) => check.passed).length ?? 0;
                const totalChecks = job.validation?.checks.length ?? 0;
                return (
                  <TableRow key={job.id}>
                    <TableCell>
                      <Link href={`/app/remediation/${job.id}`} className="font-mono text-xs font-semibold hover:text-primary hover:underline">
                        {job.id}
                      </Link>
                      <div className="text-[11px] text-muted-foreground">{job.attempts > 1 ? `${job.attempts} attempts` : "1 attempt"}</div>
                    </TableCell>
                    <TableCell className="max-w-[20rem] whitespace-normal">
                      <div className="flex items-start gap-2">
                        <SeverityBadge severity={job.finding.severity} />
                        <Link
                          href={`/app/remediation/${job.id}`}
                          className="line-clamp-2 text-sm leading-snug font-medium hover:text-primary hover:underline"
                        >
                          {job.finding.title}
                        </Link>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{job.repository}</TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <RemediationStateBadge state={job.state} />
                        <span className="line-clamp-2 max-w-[16rem] text-[11px] leading-relaxed text-muted-foreground">
                          {job.state === "published"
                            ? job.publication?.mergedAt
                              ? "Fix PR merged; finding resolved."
                              : "Draft fix PR open; awaiting review."
                            : job.state === "escalated"
                              ? job.plan.rationale
                              : totalChecks > 0
                                ? `${successChecks}/${totalChecks} checks passed`
                                : lastEntry?.note}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">
                      {lastEntry?.actor ?? "—"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {job.publication ? (
                        <a
                          href={job.publication.pullRequestUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          #{job.publication.pullRequestNumber}
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-xs whitespace-nowrap text-muted-foreground">
                      <TimeAgo iso={job.updatedAt} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        {terminal.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm text-muted-foreground">
            <HistoryIcon className="size-5" aria-hidden />
            No terminal remediation outcomes yet.
          </div>
        ) : null}
      </div>
    </div>
  );
}
