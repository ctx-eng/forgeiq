import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRightIcon,
  CircleCheckIcon,
  ExternalLinkIcon,
  GitMergeIcon,
  GitPullRequestArrowIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DemoBadge, DemoNotice, PageHeader, SectionHeading } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import { SeverityBadge, ToneBadge } from "@/components/shared/badges";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { shortSha } from "@/lib/format";

export const metadata: Metadata = { title: "Fix Pull Requests" };

export default async function FixPullRequestsPage() {
  const jobs = await getForgeIQApi().listRemediationJobs();
  const publishedJobs = jobs
    .filter((job) => job.state === "published" && job.publication)
    .sort((a, b) => ((a.publication?.publishedAt ?? "") < (b.publication?.publishedAt ?? "") ? 1 : -1));

  const merged = publishedJobs.filter((job) => job.publication?.mergedAt);
  const openDrafts = publishedJobs.filter((job) => !job.publication?.mergedAt);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Remediation"
        title="Fix pull requests"
        description="Draft pull requests published by ForgeIQ after a human approved a validated remediation patch."
        meta={
          <>
            <DemoBadge />
            <span>
              {publishedJobs.length} fix PRs published · {openDrafts.length} open draft · {merged.length} merged and tracked
            </span>
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/remediation">Fix queue</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/remediation/history">History</Link>
            </Button>
          </>
        }
      />
      <DemoNotice compact />

      <Alert>
        <ShieldCheckIcon aria-hidden />
        <AlertTitle>Draft-only publication with approval and audit trail</AlertTitle>
        <AlertDescription>
          Each fix PR is opened as a draft on a dedicated branch, references the original finding fingerprint, includes the
          recorded validation results, and attaches the <span className="font-mono">forgeiq/remediation-validation</span>{" "}
          check run. ForgeIQ never merges these PRs; merge tracking is observational only.
        </AlertDescription>
      </Alert>

      {publishedJobs.length === 0 ? (
        <Card className="items-center py-12 text-center">
          <CardContent className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
            <GitPullRequestArrowIcon className="size-5" aria-hidden />
            No fix pull requests have been published yet.
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {publishedJobs.map((job) => {
            const publication = job.publication;
            if (!publication) return null;
            const passed = job.validation?.checks.filter((check) => check.passed).length ?? 0;
            const total = job.validation?.checks.length ?? 0;
            return (
              <li key={job.id}>
                <Card className="h-full">
                  <CardHeader>
                    <SectionHeading
                      title={
                        <span className="flex flex-wrap items-center gap-2">
                          <a
                            href={publication.pullRequestUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 hover:text-primary hover:underline"
                          >
                            <GitPullRequestArrowIcon className="size-4" aria-hidden />
                            {job.repository.split("/")[1]}#{publication.pullRequestNumber}
                            <ExternalLinkIcon className="size-3" aria-hidden />
                          </a>
                          <ToneBadge tone={publication.mergedAt ? "success" : "primary"} dot>
                            {publication.mergedAt ? "Merged (tracked)" : "Open draft"}
                          </ToneBadge>
                        </span>
                      }
                      description={job.finding.title}
                    />
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SeverityBadge severity={job.finding.severity} />
                      <span className="rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] text-muted-foreground">
                        {job.patch?.generator ?? "no patch metadata"}
                      </span>
                      <span className="text-[11px] text-muted-foreground">job {job.id}</span>
                    </div>
                    <dl className="grid gap-x-4 gap-y-2 rounded-lg border bg-muted/25 p-3 sm:grid-cols-2">
                      <div>
                        <dt className="text-muted-foreground">Branch</dt>
                        <dd className="truncate font-mono text-[11px]" title={publication.branch}>
                          {publication.branch}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Commit</dt>
                        <dd className="font-mono">{shortSha(publication.commitSha)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Published</dt>
                        <dd>
                          <TimeAgo iso={publication.publishedAt} />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Merge status</dt>
                        <dd>
                          {publication.mergedAt ? (
                            <span className="inline-flex items-center gap-1 text-success">
                              <GitMergeIcon className="size-3" aria-hidden />
                              merged <TimeAgo iso={publication.mergedAt} />
                            </span>
                          ) : (
                            "Awaiting review — not merged"
                          )}
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <CircleCheckIcon className="size-3.5 text-success" aria-hidden />
                        Validation {passed}/{total} · independent review passed
                      </span>
                      <Link
                        href={`/app/remediation/${job.id}`}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        Open remediation job
                        <ArrowRightIcon className="size-3" aria-hidden />
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
