"use client";

import Link from "next/link";
import {
  ArrowRightIcon,
  CircleCheckIcon,
  GitPullRequestIcon,
  ScanSearchIcon,
  ShieldAlertIcon,
  XIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SectionHeading } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import {
  CIStatusDot,
  RemediationStateBadge,
  ReviewStatusBadge,
  RiskBadge,
  SeverityBadge,
  FindingStatusBadge,
  SecurityStatusBadge,
} from "@/components/shared/badges";
import { useWorkspaceScope } from "@/components/scope-provider";
import { avatarToneClass, formatDuration, formatNumber } from "@/lib/format";
import type {
  AuditEvent,
  DashboardData,
  PullRequest,
  RemediationJobRecord,
  ReviewRunSummary,
  SecurityFindingRecord,
} from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

function EmptyHint({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">{children}</p>
  );
}

export function ScopeSummary() {
  const { repository, repositoryId, setRepositoryId, repositories } = useWorkspaceScope();
  if (!repository) {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>
          Lists and repository views below are scoped to{" "}
          <span className="font-medium text-foreground">all {repositories.length} repositories</span>.
        </span>
        <span className="hidden sm:inline">Use the repository selector in the header to focus one repository.</span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>
        Lists and repository views below are scoped to{" "}
        <span className="font-medium text-foreground">{repository.fullName}</span>.
      </span>
      <Button variant="ghost" size="xs" onClick={() => setRepositoryId(null)} aria-label="Clear repository scope">
        <XIcon data-icon="inline-start" aria-hidden />
        Clear scope
      </Button>
      <span className="sr-only">Selected repository id: {repositoryId}</span>
    </div>
  );
}

export function RecentPullRequestsCard({ pullRequests }: { pullRequests: PullRequest[] }) {
  const { repository } = useWorkspaceScope();
  const rows = repository ? pullRequests.filter((pr) => pr.repositoryFullName === repository.fullName) : pullRequests;

  return (
    <Card className="h-full">
      <CardHeader>
        <SectionHeading
          title="Recent Pull Requests"
          description="Latest activity across connected repositories"
          action={
            <Button variant="ghost" size="xs" asChild>
              <Link href="/app/pull-requests">
                View inbox
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          }
        />
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyHint>No pull requests for this repository in the current snapshot.</EmptyHint>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pull request</TableHead>
                <TableHead className="hidden md:table-cell">Author</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead className="hidden sm:table-cell">Review</TableHead>
                <TableHead className="text-right">Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((pr) => (
                <TableRow key={pr.id}>
                  <TableCell className="max-w-[18rem] whitespace-normal">
                    <Link href={`/app/pull-requests/${pr.id}`} className="group flex flex-col gap-0.5">
                      <span className="line-clamp-1 text-sm font-medium group-hover:text-primary group-hover:underline">
                        {pr.title}
                      </span>
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="font-mono text-[11px]">#{pr.number}</span>
                        <span aria-hidden>·</span>
                        <span className="truncate">{pr.repositoryFullName}</span>
                        <span className="hidden items-center gap-1 sm:inline-flex">
                          <span aria-hidden>·</span>
                          <span className="text-success">+{pr.additions}</span>
                          <span className="text-critical">−{pr.deletions}</span>
                        </span>
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="flex items-center gap-2">
                      <Avatar className="size-5">
                        <AvatarFallback className={cn("text-[9px] font-semibold ring-1", avatarToneClass(pr.author.avatarTone))}>
                          {pr.author.initials}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-xs text-muted-foreground">{pr.author.name}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <RiskBadge level={pr.risk} />
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <span className="flex items-center gap-2">
                      <ReviewStatusBadge status={pr.reviewStatus} />
                      <CIStatusDot status={pr.ciStatus} />
                    </span>
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">
                    <TimeAgo iso={pr.lastActivityAt} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function CriticalFindingsCard({ findings }: { findings: SecurityFindingRecord[] }) {
  const { repository } = useWorkspaceScope();
  const rows = repository ? findings.filter((finding) => finding.repository === repository.fullName) : findings;

  return (
    <Card className="h-full">
      <CardHeader>
        <SectionHeading
          title="Critical Security Findings"
          description="Open critical findings ordered by last observed"
          action={
            <Button variant="ghost" size="xs" asChild>
              <Link href="/app/security/findings?severity=critical">
                All findings
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          }
        />
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyHint>No open critical security findings for this scope.</EmptyHint>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {rows.map((finding) => (
              <li key={finding.id} className="rounded-lg border bg-background/60 p-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-critical/10 text-critical">
                    <ShieldAlertIcon className="size-3.5" aria-hidden />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      href={`/app/security/findings?finding=${finding.id}`}
                      className="text-sm leading-snug font-medium hover:text-primary hover:underline"
                    >
                      {finding.title}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">{finding.repository}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <SeverityBadge severity={finding.severity} />
                      <FindingStatusBadge status={finding.status} />
                      <span className="text-[11px] text-muted-foreground">{finding.source.label}</span>
                    </div>
                    <TimeAgo iso={finding.lastSeenAt} className="text-[11px] text-muted-foreground" />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function PendingApprovalsCard({ jobs }: { jobs: RemediationJobRecord[] }) {
  const { repository } = useWorkspaceScope();
  const rows = repository ? jobs.filter((job) => job.repository === repository.fullName) : jobs;

  return (
    <Card className="h-full">
      <CardHeader>
        <SectionHeading
          title="Pending Fix Approvals"
          description="Validated patches waiting for a human decision"
          action={
            <Button variant="ghost" size="xs" asChild>
              <Link href="/app/remediation">
                Fix queue
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          }
        />
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyHint>No validated patches are awaiting approval for this scope.</EmptyHint>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {rows.map((job) => {
              const checks = job.validation?.checks.filter((check) => check.passed).length ?? 0;
              const total = job.validation?.checks.length ?? 0;
              return (
                <li key={job.id} className="rounded-lg border bg-background/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <CircleCheckIcon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Link
                          href={`/app/remediation/${job.id}`}
                          className="line-clamp-2 text-sm leading-snug font-medium hover:text-primary hover:underline"
                        >
                          {job.finding.title}
                        </Link>
                        <span className="truncate text-xs text-muted-foreground">
                          <span className="font-mono">{job.id}</span> · {job.repository.split("/")[1]}
                        </span>
                      </div>
                    </div>
                    <SeverityBadge severity={job.finding.severity} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-6 text-[11px] text-muted-foreground">
                    <span>
                      {checks}/{total} checks passed
                    </span>
                    <span>{job.patch?.generator ?? "no patch"}</span>
                    <TimeAgo iso={job.updatedAt} />
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 pl-6">
                    <Button size="xs" asChild>
                      <Link href={`/app/remediation/${job.id}`}>Review patch</Link>
                    </Button>
                    <RemediationStateBadge state={job.state} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function RecentReviewsCard({ reviews }: { reviews: ReviewRunSummary[] }) {
  const { repository } = useWorkspaceScope();
  const rows = repository ? reviews.filter((review) => review.repositoryFullName === repository.fullName) : reviews;

  return (
    <Card className="h-full">
      <CardHeader>
        <SectionHeading
          title="Recent AI Reviews"
          description="Specialist runs across pull requests"
          action={
            <Button variant="ghost" size="xs" asChild>
              <Link href="/app/reviews">
                All reviews
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          }
        />
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyHint>No review runs for this repository in the current snapshot.</EmptyHint>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {rows.map((review) => (
              <li key={review.id} className="rounded-lg border bg-background/60 p-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <ScanSearchIcon className="size-3.5" aria-hidden />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      href={`/app/pull-requests/${review.pullRequestId}`}
                      className="line-clamp-1 text-sm font-medium hover:text-primary hover:underline"
                    >
                      <span className="font-mono text-[11px] text-muted-foreground">#{review.pullRequestNumber}</span>{" "}
                      {review.title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ReviewStatusBadge status={review.status} />
                      <span className="text-[11px] text-muted-foreground">
                        {review.specialistsCompleted}/{review.specialistsTotal} specialists · {review.findings} finding
                        {review.findings === 1 ? "" : "s"} · {formatDuration(review.durationMs)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="truncate">{review.repositoryFullName}</span>
                      <span aria-hidden>·</span>
                      <TimeAgo iso={review.startedAt} />
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function RepositoryHealthCard({ repositories }: { repositories: DashboardData["repositoryHealth"] }) {
  const { repository } = useWorkspaceScope();
  const rows = repository ? repositories.filter((repo) => repo.fullName === repository.fullName) : repositories;

  return (
    <Card className="h-full">
      <CardHeader>
        <SectionHeading
          title="Repository Health"
          description="Health score combines open findings and severity"
          action={
            <Button variant="ghost" size="xs" asChild>
              <Link href="/app/repositories">
                Explorer
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          }
        />
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyHint>No repositories in scope.</EmptyHint>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map((repo) => (
              <li key={repo.repositoryId} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/app/repositories/${repo.repositoryId}`}
                    className="truncate text-sm font-medium hover:text-primary hover:underline"
                  >
                    {repo.name}
                  </Link>
                  <SecurityStatusBadge status={repo.securityStatus} />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        repo.healthScore >= 85 ? "bg-success" : repo.healthScore >= 60 ? "bg-warning" : "bg-critical"
                      )}
                      style={{ width: `${repo.healthScore}%` }}
                    />
                  </div>
                  <span className="w-8 shrink-0 text-right text-xs font-medium tabular-nums">{repo.healthScore}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    {repo.openFindings} open finding{repo.openFindings === 1 ? "" : "s"}
                  </span>
                  <span className="flex items-center gap-1">
                    <GitPullRequestIcon className="size-3" aria-hidden />
                    indexed <TimeAgo iso={repo.lastIndexedAt} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const ACTION_LABEL: Record<string, string> = {
  "review.completed": "Review completed",
  "review.started": "Review started",
  "sync.completed": "Security sync",
  "job.escalated": "Escalation",
  "remediation.created": "Remediation planned",
  "patch.validated": "Patch validated",
  "approval.granted": "Approval granted",
  "fix-pr.published": "Fix PR published",
  "job.failed": "Job failed",
  "finding.dismissed": "Finding dismissed",
  "policy.updated": "Policy updated",
};

export function EngineeringActivityCard({ events }: { events: AuditEvent[] }) {
  const { repository } = useWorkspaceScope();
  const rows = repository
    ? events.filter((event) => event.repository === repository.fullName || event.repository === "organization")
    : events;

  return (
    <Card>
      <CardHeader>
        <SectionHeading
          title="Recent Engineering Activity"
          description="Review, security sync, remediation, and approval events"
          action={
            <Button variant="ghost" size="xs" asChild>
              <Link href="/app/analytics/audit">
                Full audit log
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          }
        />
      </CardHeader>
      <CardContent>
        <ol className="relative flex flex-col gap-0">
          {rows.map((event, index) => (
            <li key={event.id} className="relative flex gap-3 pb-4 last:pb-0">
              {index < rows.length - 1 ? (
                <span className="absolute top-6 left-[11px] h-[calc(100%-16px)] w-px bg-border" aria-hidden />
              ) : null}
              <span className="relative mt-1 flex size-[22px] shrink-0 items-center justify-center rounded-full bg-muted ring-4 ring-background">
                <span className="size-1.5 rounded-full bg-primary" aria-hidden />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-sm font-medium">{ACTION_LABEL[event.action] ?? event.action}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{event.reference}</span>
                  <span className="text-[11px] text-muted-foreground">
                    · {event.repository === "organization" ? "Organization" : event.repository.split("/")[1]}
                  </span>
                  <TimeAgo iso={event.at} className="ml-auto text-[11px] text-muted-foreground" />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{event.description}</p>
                <span className="text-[11px] text-muted-foreground/80">
                  {event.actor.type === "user" ? event.actor.name : event.actor.type === "github-app" ? "GitHub App" : "ForgeIQ worker"}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

export function formatTotalTokens(input: number, output: number): string {
  return `${formatNumber(input)} in / ${formatNumber(output)} out`;
}
