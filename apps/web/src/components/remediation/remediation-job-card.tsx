import Link from "next/link";
import {
  ArrowRightIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  GitPullRequestArrowIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { RemediationStateBadge, SeverityBadge } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { REMEDIATION_ACTION_LABELS } from "@/lib/labels";
import { shortSha } from "@/lib/format";
import type { RemediationJobRecord } from "@/lib/forgeiq-api/types";

export function jobValidationSummary(job: RemediationJobRecord): { label: string; tone: "success" | "critical" | "neutral" | "primary" } {
  if (!job.validation) {
    return { label: "Validation not started", tone: "neutral" };
  }
  const total = job.validation.checks.length;
  const passed = job.validation.checks.filter((check) => check.passed).length;
  if (job.state === "validating") {
    return { label: `${passed}/${total} checks complete · still validating`, tone: "primary" };
  }
  return {
    label: `${passed}/${total} checks passed`,
    tone: job.validation.passed ? "success" : "critical",
  };
}

export function RemediationJobCard({ job }: { job: RemediationJobRecord }) {
  const validation = jobValidationSummary(job);
  const generator = job.patch?.generator ?? (job.plan.action === "escalate" ? "policy:applied" : "not generated");
  const approved = Boolean(job.approval.approvedBy);

  return (
    <Card className="gap-0 py-0 transition-shadow hover:ring-primary/25">
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold">{job.id}</span>
            <RemediationStateBadge state={job.state} />
            <SeverityBadge severity={job.finding.severity} />
            {job.stale ? (
              <span className="tone tone-critical inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[11px] font-medium">
                <TriangleAlertIcon className="size-3" aria-hidden />
                Stale patch
              </span>
            ) : null}
          </div>
          <TimeAgo iso={job.updatedAt} className="text-[11px] text-muted-foreground" />
        </div>

        <div className="flex flex-col gap-1">
          <Link
            href={`/app/remediation/${job.id}`}
            className="text-sm leading-snug font-medium hover:text-primary hover:underline"
          >
            {job.finding.title}
          </Link>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <Link href={`/app/repositories/${job.repositoryId}`} className="hover:text-foreground hover:underline">
              {job.repository}
            </Link>
            <span aria-hidden>·</span>
            <span className="font-mono">→ {job.targetBranch}</span>
            <span aria-hidden>·</span>
            <span className="font-mono">base {shortSha(job.baseCommitSha)}</span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 rounded-lg border bg-muted/25 p-2.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Plan</span>
            <span className="font-medium">{REMEDIATION_ACTION_LABELS[job.plan.action]}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Generator</span>
            <span className="max-w-[65%] truncate font-mono" title={generator}>
              {generator}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Validation</span>
            <span
              className={
                validation.tone === "success"
                  ? "font-medium text-success"
                  : validation.tone === "critical"
                    ? "font-medium text-critical"
                    : validation.tone === "primary"
                      ? "font-medium text-primary"
                      : "text-muted-foreground"
              }
            >
              {validation.label}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Independent review</span>
            <span className="flex items-center gap-1 font-medium">
              {job.independentReview ? (
                job.independentReview.passed ? (
                  <>
                    <CircleCheckIcon className="size-3 text-success" aria-hidden />
                    Passed
                  </>
                ) : (
                  <>
                    <CircleXIcon className="size-3 text-critical" aria-hidden />
                    Failed
                  </>
                )
              ) : (
                "Not run"
              )}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Approval</span>
            <span className="flex items-center gap-1 font-medium">
              {approved ? (
                <>
                  <CircleCheckIcon className="size-3 text-success" aria-hidden />
                  Approved by {job.approval.approvedBy}
                </>
              ) : job.approval.rejectedBy ? (
                <>
                  <CircleXIcon className="size-3 text-critical" aria-hidden />
                  Rejected by {job.approval.rejectedBy}
                </>
              ) : job.state === "escalated" ? (
                <>
                  <ShieldAlertIcon className="size-3 text-warning" aria-hidden />
                  Needs security owner
                </>
              ) : (
                <>
                  <ClockIcon className="size-3 text-muted-foreground" aria-hidden />
                  Awaiting human approval
                </>
              )}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {job.publication ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <GitPullRequestArrowIcon className="size-3.5" aria-hidden />
              Fix PR{" "}
              <a
                href={job.publication.pullRequestUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary hover:underline"
              >
                #{job.publication.pullRequestNumber}
              </a>
              {job.publication.mergedAt ? "merged" : "open (draft)"}
            </span>
          ) : (
            <span className="text-[11px] text-muted-foreground">
              {job.attempts > 1 ? `Attempt ${job.attempts} of 3 · ` : ""}
              {job.publication ? "" : job.state === "published" ? "Published" : "No fix PR yet"}
            </span>
          )}
          <Link
            href={`/app/remediation/${job.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Review patch
            <ArrowRightIcon className="size-3" aria-hidden />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
