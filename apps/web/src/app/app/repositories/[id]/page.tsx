import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRightIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  ExternalLinkIcon,
  FolderTreeIcon,
  GitCommitHorizontalIcon,
  GitPullRequestIcon,
  LayersIcon,
  ShieldAlertIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  FindingStatusBadge,
  RemediationStateBadge,
  ReviewStatusBadge,
  RiskBadge,
  SecurityStatusBadge,
  SeverityBadge,
  ToneBadge,
} from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { DemoBadge, DemoNotice, SectionHeading } from "@/components/shared/page";
import { DependencyGraph } from "@/components/repositories/dependency-graph";
import { LanguageBar } from "@/components/repositories/repository-card";
import { GitHubMark } from "@/components/shell/logo";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { formatDateTime, formatDuration, formatNumber, shortSha } from "@/lib/format";
import { OPEN_SECURITY_STATUSES } from "@/lib/forgeiq-api/demo/security";
import { cn } from "@/lib/utils";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const repository = await getForgeIQApi().getRepository(id);
  if (!repository) return { title: "Repository" };
  return { title: repository.fullName, description: repository.description };
}

const RULE_TYPE_LABEL: Record<string, string> = {
  "forbidden-file-import": "Forbidden file import",
  "forbidden-package-dependency": "Forbidden package dependency",
  "dependency-cycle": "Dependency cycle",
};

export default async function RepositoryDetailPage({ params }: PageProps) {
  const { id } = await params;
  const api = getForgeIQApi();
  const [repository, pullRequests, findings, reviewRuns, jobs] = await Promise.all([
    api.getRepository(id),
    api.listPullRequests(),
    api.listSecurityFindings(),
    api.listReviewRuns(),
    api.listRemediationJobs(),
  ]);

  if (!repository) notFound();

  const repoPrs = pullRequests.filter((pr) => pr.repositoryId === repository.id);
  const repoFindings = findings
    .filter((finding) => finding.repository === repository.fullName)
    .sort((a, b) => {
      const rank = { critical: 5, high: 4, medium: 3, low: 2, info: 1 } as const;
      return rank[b.severity] - rank[a.severity] || (a.lastSeenAt < b.lastSeenAt ? 1 : -1);
    });
  const openFindings = repoFindings.filter((finding) => OPEN_SECURITY_STATUSES.includes(finding.status));
  const repoReviews = reviewRuns.filter((review) => review.repositoryFullName === repository.fullName).slice(0, 5);
  const repoJobs = jobs.filter((job) => job.repository === repository.fullName).slice(0, 4);
  const analyzed = repository.analysisLanguages.length > 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 border-b pb-5">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/app/repositories" className="hover:text-foreground hover:underline">
            Repositories
          </Link>
          <ChevronRightIcon className="size-3.5" aria-hidden />
          <span className="font-medium text-foreground">{repository.fullName}</span>
        </nav>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{repository.fullName}</h1>
              <ToneBadge tone="neutral">{repository.visibility}</ToneBadge>
              <SecurityStatusBadge status={repository.securityStatus} />
              <ToneBadge tone="primary">{repository.primaryLanguage}</ToneBadge>
              {!analyzed ? <ToneBadge tone="high">Metadata-only</ToneBadge> : null}
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{repository.description}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <ClockIcon className="size-3.5" aria-hidden />
                last indexed <TimeAgo iso={repository.lastIndexedAt} />
              </span>
              <span className="font-mono">commit {shortSha(repository.indexedCommit)}</span>
              <span>
                indexed in <span className="tabular-nums">{formatDuration(repository.indexDurationMs)}</span>
              </span>
              <span>
                {repository.lastReviewAt ? (
                  <>
                    last review <TimeAgo iso={repository.lastReviewAt} />
                  </>
                ) : (
                  "no review runs yet"
                )}
              </span>
              <span className="flex items-center gap-1">
                <GitPullRequestIcon className="size-3.5" aria-hidden />
                {repository.openPullRequests} open PR{repository.openPullRequests === 1 ? "" : "s"}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {repository.frameworks.map((framework) => (
                <span key={framework} className="rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] text-muted-foreground">
                  {framework}
                </span>
              ))}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/intelligence">
                <LayersIcon data-icon="inline-start" aria-hidden />
                Intelligence
              </Link>
            </Button>
            <Button size="sm" asChild>
              <a
                href={`https://github.com/${repository.fullName}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <GitHubMark data-icon="inline-start" aria-hidden />
                View on GitHub
                <ExternalLinkIcon data-icon="inline-end" aria-hidden />
              </a>
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DemoBadge />
          <DemoNotice compact className="flex-1">
            Demo data — repository index, dependency graph, and policy evaluation are fixture records shaped like{" "}
            <span className="font-mono">RepositoryIndex</span>.
          </DemoNotice>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {[
          { label: "Health score", value: `${repository.healthScore}/100`, hint: "Weighted by open findings" },
          { label: "Open findings", value: repository.openFindings, hint: `${repository.criticalFindings} critical` },
          { label: "Indexed files", value: formatNumber(repository.fileCount), hint: `${repository.testFileCount} test files` },
          { label: "Workspace packages", value: repository.workspacePackages.length, hint: `${repository.dependencyCount} dependencies` },
          { label: "Open pull requests", value: repository.openPullRequests, hint: `${repoPrs.length} total in snapshot` },
          {
            label: "Analysis languages",
            value: repository.analysisLanguages.length || 0,
            hint: analyzed ? repository.analysisLanguages.join(", ") : "none supported",
          },
        ].map((stat) => (
          <Card key={stat.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className="text-xl font-semibold tabular-nums">{stat.value}</span>
              <span className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">{stat.hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <SectionHeading
                title="Repository summary"
                description="Index metadata, language distribution, and coverage limits reported by the indexer"
                action={
                  <span className="flex items-center gap-2 text-xs font-medium">
                    <CircleCheckIcon className={cn("size-3.5", analyzed ? "text-success" : "text-warning")} aria-hidden />
                    {analyzed ? "Indexed for review" : "Not analyzable"}
                  </span>
                }
              />
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3">
                  <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Languages</h3>
                  <LanguageBar languages={repository.languages} className="h-2" />
                  <ul className="mt-1 flex flex-col gap-1.5">
                    {repository.languages.map((language) => (
                      <li key={language.name} className="flex items-center justify-between gap-2 text-xs">
                        <span>{language.name}</span>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {language.percent}% · {formatNumber(Math.round(language.bytes / 1024))} KB
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3">
                  <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">File distribution</h3>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                    <div>
                      <dt className="text-muted-foreground">Indexed files</dt>
                      <dd className="font-medium tabular-nums">{formatNumber(repository.fileCount)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Test files</dt>
                      <dd className="font-medium tabular-nums">{formatNumber(repository.testFileCount)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Dependencies</dt>
                      <dd className="font-medium tabular-nums">{repository.dependencyCount}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Index duration</dt>
                      <dd className="font-medium tabular-nums">{formatDuration(repository.indexDurationMs)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Cache hits / misses</dt>
                      <dd className="font-medium tabular-nums">
                        {repository.cache.hits} / {repository.cache.misses}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Oversized skipped</dt>
                      <dd className="font-medium tabular-nums">{repository.oversizedSkipped}</dd>
                    </div>
                  </dl>
                  <div className="mt-1 flex flex-col gap-1 border-t pt-2">
                    <span className="text-[11px] text-muted-foreground">Supported analysis adapters used</span>
                    <div className="flex flex-wrap gap-1">
                      {repository.analysisLanguages.length > 0 ? (
                        repository.analysisLanguages.map((language) => (
                          <span key={language} className="rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px]">
                            {language}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          None — this repository only contains languages the review engine does not analyze.
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {repository.unsupportedFiles.length > 0 ? (
                <div className="rounded-lg border border-dashed bg-muted/20 p-3 text-xs">
                  <h3 className="font-medium">Files recognized but not analyzed</h3>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    These files are counted for coverage reporting only. No review finding, symbol, or dependency edge is
                    claimed for them.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {repository.unsupportedFiles.map((entry) => (
                      <span key={entry.extension} className="rounded-md border bg-background px-1.5 py-0.5 font-mono text-[11px]">
                        {entry.extension} × {entry.count}
                      </span>
                    ))}
                  </div>
                  {repository.fileLimitReached ? (
                    <p className="mt-2 text-[11px] text-warning">
                      The walk reached the configured file limit — coverage may be incomplete.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Dependency graph"
                description="Workspace packages, modules, and external dependencies with edge direction from dependant to dependency"
              />
            </CardHeader>
            <CardContent>
              <DependencyGraph
                nodes={repository.dependencyGraph.nodes}
                edges={repository.dependencyGraph.edges}
                ariaLabel={`Dependency graph for ${repository.fullName}`}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Workspace package map"
                description="Packages discovered from workspace manifests with their layer and declared dependencies"
              />
            </CardHeader>
            <CardContent>
              {repository.workspacePackages.length === 0 ? (
                <Empty className="py-8">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <FolderTreeIcon aria-hidden />
                    </EmptyMedia>
                    <EmptyTitle>No workspace packages</EmptyTitle>
                    <EmptyDescription>
                      This repository has no pnpm/npm workspace manifests the indexer recognizes. Module relationships are
                      shown in the dependency graph instead.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="w-full overflow-x-auto">
                  <Table className="min-w-[640px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Package</TableHead>
                        <TableHead className="hidden sm:table-cell">Layer</TableHead>
                        <TableHead>Depends on</TableHead>
                        <TableHead className="text-right">Indexed files</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {repository.workspacePackages.map((pkg) => (
                        <TableRow key={pkg.name}>
                          <TableCell>
                            <div className="font-mono text-xs font-medium">{pkg.name}</div>
                            <div className="text-[11px] text-muted-foreground">{pkg.root}</div>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <ToneBadge tone={pkg.layer === "core" ? "primary" : pkg.layer === "application" ? "info" : "neutral"}>
                              {pkg.layer}
                            </ToneBadge>
                          </TableCell>
                          <TableCell>
                            {pkg.dependencies.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {pkg.dependencies.map((dependency) => (
                                  <span key={dependency} className="rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px]">
                                    {dependency.replace("@forgeiq/", "")}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">none</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{pkg.indexedFiles}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Architecture policies"
                description="Repository-level policy evaluation from the indexer"
                action={
                  <Button variant="ghost" size="xs" asChild>
                    <Link href="/app/settings/policies/review">
                      Policy settings
                      <ArrowRightIcon data-icon="inline-end" aria-hidden />
                    </Link>
                  </Button>
                }
              />
            </CardHeader>
            <CardContent>
              {repository.architecturePolicies.length === 0 ? (
                <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                  No architecture policies are configured for this repository.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {repository.architecturePolicies.map((policy) => (
                    <li key={policy.id} className="rounded-lg border bg-background/60 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <ShieldAlertIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-sm font-medium">{policy.title}</span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {policy.id} · {RULE_TYPE_LABEL[policy.ruleType] ?? policy.ruleType}
                            </span>
                          </div>
                        </div>
                        <SeverityBadge severity={policy.severity} />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 pl-5.5">
                        <code className="rounded-md border bg-muted/50 px-1.5 py-0.5 font-mono text-[11px]">{policy.rule}</code>
                        {policy.violations > 0 ? (
                          <ToneBadge tone="critical" dot>
                            {policy.violations} violation{policy.violations === 1 ? "" : "s"}
                          </ToneBadge>
                        ) : (
                          <ToneBadge tone="success" dot>
                            No violations
                          </ToneBadge>
                        )}
                        {policy.exemptions > 0 ? (
                          <ToneBadge tone="neutral">
                            {policy.exemptions} exemption{policy.exemptions === 1 ? "" : "s"}
                          </ToneBadge>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading title="Recent commits" description="Latest commits observed on the default branch" />
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-0">
                {repository.recentCommits.map((commit, index) => (
                  <li key={commit.sha} className="relative flex gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <GitCommitHorizontalIcon className="size-3.5" aria-hidden />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium">{commit.message}</span>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                        <span className="font-mono">{shortSha(commit.sha)}</span>
                        <span>{commit.author}</span>
                        <span>
                          {commit.filesChanged} file{commit.filesChanged === 1 ? "" : "s"} ·{" "}
                          <span className="text-success">+{commit.additions}</span>{" "}
                          <span className="text-critical">−{commit.deletions}</span>
                        </span>
                        <span className="ml-auto">
                          <TimeAgo iso={commit.at} />
                        </span>
                      </div>
                    </div>
                    {index === 0 ? <ToneBadge tone="primary">HEAD</ToneBadge> : null}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <aside className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <SectionHeading
                title="Pull requests"
                description={`${repoPrs.length} in the snapshot`}
                action={
                  <Button variant="ghost" size="xs" asChild>
                    <Link href="/app/pull-requests">
                      Inbox
                      <ArrowRightIcon data-icon="inline-end" aria-hidden />
                    </Link>
                  </Button>
                }
              />
            </CardHeader>
            <CardContent>
              {repoPrs.length === 0 ? (
                <p className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                  No pull requests for this repository.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {repoPrs.slice(0, 5).map((pr) => (
                    <li key={pr.id} className="rounded-lg border bg-background/60 p-2.5">
                      <Link
                        href={`/app/pull-requests/${pr.id}`}
                        className="line-clamp-2 text-sm leading-snug font-medium hover:text-primary hover:underline"
                      >
                        <span className="font-mono text-[11px] text-muted-foreground">#{pr.number}</span> {pr.title}
                      </Link>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <RiskBadge level={pr.risk} />
                        <ReviewStatusBadge status={pr.reviewStatus} />
                        <span className="ml-auto text-[11px] text-muted-foreground">
                          <TimeAgo iso={pr.lastActivityAt} />
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Security findings"
                description={`${openFindings.length} open · ${repoFindings.length} total`}
                action={
                  <Button variant="ghost" size="xs" asChild>
                    <Link href="/app/security/findings">
                      All findings
                      <ArrowRightIcon data-icon="inline-end" aria-hidden />
                    </Link>
                  </Button>
                }
              />
            </CardHeader>
            <CardContent>
              {repoFindings.length === 0 ? (
                <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                  <CircleCheckIcon className="size-4 text-success" aria-hidden />
                  No security findings for this repository.
                </div>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {repoFindings.slice(0, 6).map((finding) => (
                    <li key={finding.id} className="rounded-lg border bg-background/60 p-2.5">
                      <Link
                        href={`/app/security/findings?finding=${finding.id}`}
                        className="line-clamp-2 text-sm leading-snug font-medium hover:text-primary hover:underline"
                      >
                        {finding.title}
                      </Link>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <SeverityBadge severity={finding.severity} />
                        <FindingStatusBadge status={finding.status} />
                        <span className="ml-auto text-[11px] text-muted-foreground">
                          <TimeAgo iso={finding.lastSeenAt} />
                        </span>
                      </div>
                    </li>
                  ))}
                  {repoFindings.length > 6 ? (
                    <li className="text-center text-[11px] text-muted-foreground">
                      +{repoFindings.length - 6} more findings in the full table
                    </li>
                  ) : null}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Review history"
                description="Recent AI reviews for this repository"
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
              {repoReviews.length === 0 ? (
                <p className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                  No review runs recorded for this repository.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {repoReviews.map((review) => (
                    <li key={review.id} className="rounded-lg border bg-background/60 p-2.5">
                      <Link
                        href={`/app/pull-requests/${review.pullRequestId}`}
                        className="line-clamp-1 text-sm font-medium hover:text-primary hover:underline"
                      >
                        <span className="font-mono text-[11px] text-muted-foreground">#{review.pullRequestNumber}</span>{" "}
                        {review.title}
                      </Link>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <ReviewStatusBadge status={review.status} />
                        <span className="text-[11px] text-muted-foreground">
                          {review.findings} finding{review.findings === 1 ? "" : "s"} · {formatDuration(review.durationMs)}
                        </span>
                        <span className="ml-auto text-[11px] text-muted-foreground">
                          <TimeAgo iso={review.startedAt} />
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Remediation jobs"
                description="Fix queue activity for this repository"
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
              {repoJobs.length === 0 ? (
                <p className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                  No remediation jobs for this repository.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {repoJobs.map((job) => (
                    <li key={job.id} className="rounded-lg border bg-background/60 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/app/remediation/${job.id}`} className="font-mono text-xs font-semibold hover:text-primary hover:underline">
                          {job.id}
                        </Link>
                        <RemediationStateBadge state={job.state} />
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{job.finding.title}</p>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <GitPullRequestIcon className="size-3" aria-hidden />
                        {job.publication ? `Fix PR #${job.publication.pullRequestNumber}` : job.plan.action}
                        <span className="ml-auto">
                          <TimeAgo iso={job.updatedAt} />
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card size="sm" className="bg-muted/25">
            <CardContent className="flex flex-col gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <CircleXIcon className="size-3.5" aria-hidden />
                Index facts
              </span>
              <span>Indexed at {formatDateTime(repository.lastIndexedAt)} against commit {shortSha(repository.indexedCommit)}.</span>
              <span>
                ForgeIQ only claims analysis for languages with an adapter ({repository.analysisLanguages.join(", ") || "none here"}).
                Unsupported files are reported as skipped, never as analyzed.
              </span>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
