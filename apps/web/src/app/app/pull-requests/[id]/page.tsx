import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronRightIcon,
  ClockIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  MessageSquareTextIcon,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { CIStatusBadge, ReviewStatusBadge, RiskBadge } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { DemoBadge, DemoNotice } from "@/components/shared/page";
import { SpecialistCards, ReviewOverview } from "@/components/pull-requests/review-overview";
import { ReviewHeaderActions } from "@/components/pull-requests/review-header-actions";
import { ReviewWorkspace } from "@/components/pull-requests/workspace/review-workspace";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { avatarToneClass, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const detail = await getForgeIQApi().getPullRequestReview(id);
  if (!detail) return { title: "Pull request" };
  return {
    title: `#${detail.pullRequest.number} ${detail.pullRequest.title}`,
    description: detail.run.summary.slice(0, 160),
  };
}

export default async function PullRequestReviewPage({ params }: PageProps) {
  const { id } = await params;
  const detail = await getForgeIQApi().getPullRequestReview(id);
  if (!detail) notFound();

  const { pullRequest: pr, run } = detail;
  const criticalCount = run.findings.filter((finding) => finding.severity === "critical").length;
  const highCount = run.findings.filter((finding) => finding.severity === "high").length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 border-b pb-5">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/app/pull-requests" className="hover:text-foreground hover:underline">
            Pull Requests
          </Link>
          <ChevronRightIcon className="size-3.5" aria-hidden />
          <Link href={`/app/repositories/${pr.repositoryId}`} className="hover:text-foreground hover:underline">
            {pr.repositoryFullName}
          </Link>
          <ChevronRightIcon className="size-3.5" aria-hidden />
          <span className="font-mono text-foreground">#{pr.number}</span>
        </nav>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2.5">
            <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance">
              <span className="text-muted-foreground">#{pr.number}</span> {pr.title}
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{pr.description}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Avatar className="size-5">
                  <AvatarFallback className={cn("text-[9px] font-semibold ring-1", avatarToneClass(pr.author.avatarTone))}>
                    {pr.author.initials}
                  </AvatarFallback>
                </Avatar>
                <span className="font-medium text-foreground">{pr.author.name}</span>
                <span>@{pr.author.login}</span>
              </span>
              <span className="flex items-center gap-1 rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px]">
                <GitBranchIcon className="size-3" aria-hidden />
                {pr.headBranch}
                <span aria-hidden>→</span>
                {pr.baseBranch}
              </span>
              <span className="flex items-center gap-1 font-mono text-[11px]">
                <GitCommitHorizontalIcon className="size-3.5" aria-hidden />
                {pr.headSha.slice(0, 7)}
                <span className="font-sans">· {pr.commits} commits</span>
              </span>
              <span className="tabular-nums">
                <span className="text-success">+{pr.additions}</span> <span className="text-critical">−{pr.deletions}</span> ·{" "}
                {pr.changedFiles} files
              </span>
              <span className="flex items-center gap-1">
                <ClockIcon className="size-3.5" aria-hidden />
                updated <TimeAgo iso={pr.lastActivityAt} />
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <ReviewStatusBadge status={pr.reviewStatus} />
              <CIStatusBadge status={pr.ciStatus} />
              <RiskBadge level={pr.risk} />
              <span className="text-[11px] text-muted-foreground tabular-nums">risk score {pr.riskScore}/100</span>
              {criticalCount > 0 ? (
                <span className="tone tone-critical rounded-full border px-2 py-0.5 text-[11px] font-medium">
                  {criticalCount} critical finding{criticalCount === 1 ? "" : "s"}
                </span>
              ) : null}
              {highCount > 0 ? (
                <span className="tone tone-high rounded-full border px-2 py-0.5 text-[11px] font-medium">
                  {highCount} high
                </span>
              ) : null}
              {pr.labels.map((label) => (
                <span key={label} className="rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] text-muted-foreground">
                  {label}
                </span>
              ))}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ReviewHeaderActions htmlUrl={pr.htmlUrl} prNumber={pr.number} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DemoBadge />
          <DemoNotice compact className="flex-1">
            Demo data — review findings, diffs, and specialist results are fixture records. The review assistant answers
            from the same fixtures; no model provider is called.
          </DemoNotice>
        </div>
      </div>

      <ReviewOverview detail={detail} />

      <section className="flex flex-col gap-3" aria-labelledby="specialists-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="specialists-heading" className="text-sm font-semibold tracking-tight">
              Review specialists
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Five specialist passes with independent evidence validation.{" "}
              {run.specialists.filter((specialist) => specialist.status === "completed").length} of{" "}
              {run.specialists.length} completed.
            </p>
          </div>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {formatNumber(run.modelUsage.inputTokens)} input tokens · {formatNumber(run.modelUsage.outputTokens)} output tokens
          </span>
        </div>
        <SpecialistCards specialists={run.specialists} />
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="changes-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="changes-heading" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              Code changes &amp; findings
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
                {pr.changedFiles} files
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pick a finding in the panel to jump to its line, or click a marker in the diff to open its details.
            </p>
          </div>
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <MessageSquareTextIcon className="size-3.5" aria-hidden />
            {run.findings.length} finding{run.findings.length === 1 ? "" : "s"} · {run.files.length} files reviewed
          </span>
        </div>
        <ReviewWorkspace detail={detail} />
      </section>
    </div>
  );
}
