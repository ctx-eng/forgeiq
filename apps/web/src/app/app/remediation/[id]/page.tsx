import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronRightIcon,
  CircleCheckIcon,
  CircleXIcon,
  FileCode2Icon,
  FileTextIcon,
  GitPullRequestArrowIcon,
  LockIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
  WrenchIcon,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  FindingStatusBadge,
  RemediationStateBadge,
  SeverityBadge,
  ToneBadge,
} from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { DemoBadge, DemoNotice, SectionHeading } from "@/components/shared/page";
import { RemediationActions } from "@/components/remediation/remediation-actions";
import { RemediationTimeline } from "@/components/remediation/remediation-timeline";
import { SimpleDiff } from "@/components/remediation/simple-diff";
import { ValidationChecklist } from "@/components/remediation/validation-checklist";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { formatDateTime, shortSha } from "@/lib/format";
import { REMEDIATION_ACTION_LABELS, SECURITY_CATEGORY_LABELS } from "@/lib/labels";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const job = await getForgeIQApi().getRemediationJob(id);
  if (!job) return { title: "Remediation job" };
  return { title: `${job.id} · ${job.finding.title}` };
}

const SAFETY_RULES = [
  "Human approval is required before publishing any fix PR.",
  "ForgeIQ never merges code — every fix PR is a draft.",
  "Secret findings never produce a patch or replacement credential.",
  "Malware findings are always escalated to a person.",
  "Stale patches (base commit moved) are rejected at publish time.",
  "Every approval and publication is written to the remediation audit log.",
];

export default async function RemediationDetailPage({ params }: PageProps) {
  const { id } = await params;
  const api = getForgeIQApi();
  const [job, findings] = await Promise.all([api.getRemediationJob(id), api.listSecurityFindings()]);
  if (!job) notFound();

  const finding = findings.find((candidate) => candidate.fingerprint === job.finding.fingerprint) ?? null;
  const lastPublication = job.publication;
  const patch = job.patch;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 border-b pb-5">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/app/remediation" className="hover:text-foreground hover:underline">
            Remediation
          </Link>
          <ChevronRightIcon className="size-3.5" aria-hidden />
          <Link href="/app/remediation" className="hover:text-foreground hover:underline">
            Fix queue
          </Link>
          <ChevronRightIcon className="size-3.5" aria-hidden />
          <span className="font-mono text-foreground">{job.id}</span>
        </nav>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <RemediationStateBadge state={job.state} />
              <SeverityBadge severity={job.finding.severity} />
              <Badge variant="outline">{SECURITY_CATEGORY_LABELS[job.finding.category]}</Badge>
              <ToneBadge tone="primary">{REMEDIATION_ACTION_LABELS[job.plan.action]}</ToneBadge>
              {job.stale ? (
                <span className="tone tone-critical inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[11px] font-medium">
                  <TriangleAlertIcon className="size-3" aria-hidden />
                  Stale patch
                </span>
              ) : null}
            </div>
            <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance">{job.finding.title}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>
                <span className="font-mono font-semibold text-foreground">{job.id}</span> · remediation job
              </span>
              <Link href={`/app/repositories/${job.repositoryId}`} className="hover:text-foreground hover:underline">
                {job.repository}
              </Link>
              <span className="font-mono">→ {job.targetBranch}</span>
              <span className="font-mono">base {shortSha(job.baseCommitSha)}</span>
              <span>
                created <TimeAgo iso={job.createdAt} /> · updated <TimeAgo iso={job.updatedAt} />
              </span>
              {job.attempts > 1 ? <span>attempt {job.attempts} of 3</span> : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {finding ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/app/security/findings?finding=${finding.id}`}>
                  <ShieldCheckIcon data-icon="inline-start" aria-hidden />
                  Open finding
                </Link>
              </Button>
            ) : null}
            {lastPublication ? (
              <Button size="sm" asChild>
                <a href={lastPublication.pullRequestUrl} target="_blank" rel="noopener noreferrer">
                  <GitPullRequestArrowIcon data-icon="inline-start" aria-hidden />
                  Fix PR #{lastPublication.pullRequestNumber}
                </a>
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DemoBadge />
          <DemoNotice compact className="flex-1">
            Demo data — validation checks, review results, and publication metadata are fixture records from the
            remediation pipeline. Approval and publish actions in this view are simulated and clearly marked.
          </DemoNotice>
        </div>
      </div>

      {job.stale ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>Stale patch — rejected at publish</AlertTitle>
          <AlertDescription>
            {job.approval.note ??
              "The patch base commit no longer matches the target branch head. ForgeIQ rejects stale patches; re-run remediation against the current head commit."}
          </AlertDescription>
        </Alert>
      ) : null}

      {job.state === "escalated" ? (
        <Alert>
          <ShieldAlertIcon aria-hidden />
          <AlertTitle>Escalated to a human security owner</AlertTitle>
          <AlertDescription>{job.plan.rationale}</AlertDescription>
        </Alert>
      ) : null}

      {job.state === "failed" ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>Validation failed</AlertTitle>
          <AlertDescription>
            {job.history[job.history.length - 1]?.note ??
              "The latest validation run failed. The job will be retried on the next remediation sweep until the attempt limit."}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <SectionHeading
                title="Original finding"
                description="The normalized security finding this remediation is bound to"
                action={finding ? <FindingStatusBadge status={finding.status} /> : null}
              />
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {finding ? (
                <>
                  <p className="text-sm leading-relaxed text-foreground/90">{finding.description}</p>
                  <dl className="grid gap-x-4 gap-y-2.5 rounded-lg border bg-muted/25 p-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">Fingerprint</dt>
                      <dd className="font-mono text-[11px] break-all">{finding.fingerprint}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Source</dt>
                      <dd>{finding.source.label}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Location</dt>
                      <dd className="font-mono break-all">
                        {finding.location?.path
                          ? `${finding.location.path}${finding.location.startLine ? `:${finding.location.startLine}` : ""}`
                          : finding.location?.packageName
                            ? `${finding.location.packageName}@${finding.evidence.affectedVersion ?? "?"}`
                            : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Fixed version</dt>
                      <dd className="font-mono">{finding.evidence.fixedVersion ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">First detected</dt>
                      <dd className="tabular-nums">{formatDateTime(finding.firstDetectedAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Last observed</dt>
                      <dd className="tabular-nums">{formatDateTime(finding.lastSeenAt)}</dd>
                    </div>
                  </dl>
                  <Alert>
                    <WrenchIcon aria-hidden />
                    <AlertTitle>Recommended action</AlertTitle>
                    <AlertDescription>{finding.recommendedAction}</AlertDescription>
                  </Alert>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  The originating finding is not present in the current findings snapshot. The bound fingerprint is{" "}
                  <span className="font-mono text-xs">{job.finding.fingerprint}</span>.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Remediation plan"
                description="Deterministic plan produced by the planner before any patch exists"
                action={<ToneBadge tone="primary">{REMEDIATION_ACTION_LABELS[job.plan.action]}</ToneBadge>}
              />
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="text-sm leading-relaxed text-foreground/90">{job.plan.rationale}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border bg-background/60 p-3">
                  <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Target paths</h3>
                  {job.plan.targetPaths.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {job.plan.targetPaths.map((path) => (
                        <span key={path} className="rounded-md border bg-muted/50 px-1.5 py-0.5 font-mono text-[11px]">
                          {path}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-xs text-muted-foreground">No automatic file changes planned.</p>
                  )}
                </div>
                <div className="rounded-lg border bg-background/60 p-3">
                  <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Approval policy</h3>
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                    <LockIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    {job.plan.requiresApproval
                      ? "Explicit human approval is required before publication. The pipeline stops at validated."
                      : "No approval requirement recorded for this plan."}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Proposed code changes"
                description="Before/after diff and full patched files generated by the patch step"
                action={
                  patch ? (
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      +{patch.additions} −{patch.deletions} · {patch.files.length} file{patch.files.length === 1 ? "" : "s"}
                    </span>
                  ) : null
                }
              />
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {patch ? (
                <>
                  <dl className="grid gap-x-4 gap-y-2 rounded-lg border bg-muted/25 p-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">Generator</dt>
                      <dd className="font-mono text-[11px] break-all">{patch.generator}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Patch base commit</dt>
                      <dd className="font-mono">{shortSha(patch.baseCommitSha)}</dd>
                    </div>
                    {Object.entries(patch.metadata).map(([key, value]) => (
                      <div key={key}>
                        <dt className="text-muted-foreground">{key}</dt>
                        <dd className="font-mono text-[11px] break-all">{value}</dd>
                      </div>
                    ))}
                  </dl>

                  <div className="flex flex-col gap-3">
                    {job.diffFiles.map((file) => (
                      <div key={file.path} className="flex flex-col gap-2">
                        <SimpleDiff path={file.path} lines={file.lines} />
                        {patch.files.find((candidate) => candidate.path === file.path) ? (
                          <details className="group rounded-lg border bg-muted/20">
                            <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs font-medium select-none">
                              <FileTextIcon className="size-3.5 text-muted-foreground" aria-hidden />
                              View full patched file · <span className="font-mono">{file.path}</span>
                            </summary>
                            <pre className="scrollbar-thin max-h-80 overflow-auto border-t p-3 font-mono text-[11px] leading-relaxed">
                              <code>{patch.files.find((candidate) => candidate.path === file.path)?.content}</code>
                            </pre>
                          </details>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
                  <FileCode2Icon className="size-5 text-muted-foreground" aria-hidden />
                  <p className="text-sm font-medium">No patch generated yet</p>
                  <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                    {job.state === "planned"
                      ? "This job is planned. The patch generator has not produced a change set yet."
                      : job.state === "escalated"
                        ? "Escalated jobs never receive an automatic patch. A security owner decides the manual action."
                        : "No proposed changes are attached to this job."}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Validation checklist"
                description="Recorded results from the validation pipeline — nothing is shown as passed without a result"
              />
            </CardHeader>
            <CardContent>
              <ValidationChecklist job={job} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading
                title="Independent review"
                description="Second-pass review that re-checks the patch against validation gates"
                action={
                  job.independentReview ? (
                    <ToneBadge tone={job.independentReview.passed ? "success" : "critical"} dot>
                      {job.independentReview.passed ? "Passed" : "Failed"}
                    </ToneBadge>
                  ) : null
                }
              />
            </CardHeader>
            <CardContent>
              {job.independentReview ? (
                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    {job.independentReview.passed ? (
                      <CircleCheckIcon className="size-3.5 text-success" aria-hidden />
                    ) : (
                      <CircleXIcon className="size-3.5 text-critical" aria-hidden />
                    )}
                    <span>
                      Reviewer <span className="font-medium text-foreground">{job.independentReview.reviewer}</span> · ran{" "}
                      <TimeAgo iso={job.independentReview.ranAt} />
                    </span>
                  </div>
                  {job.independentReview.findings.length > 0 ? (
                    <ul className="flex flex-col gap-1 rounded-lg border bg-background/60 p-3">
                      {job.independentReview.findings.map((finding) => (
                        <li key={finding} className="flex items-start gap-1.5 text-muted-foreground">
                          <span className="mt-1.5 size-1 shrink-0 rounded-full bg-critical" aria-hidden />
                          {finding}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="leading-relaxed text-muted-foreground">
                      The independent review recorded no blocking findings for this patch.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {job.state === "validating"
                    ? "Independent review runs after sandbox validation completes. No result is recorded yet."
                    : "Independent review has not run for this job."}
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <SectionHeading
                title="Approval & publication"
                description={
                  lastPublication
                    ? "Publication metadata from the GitHub App"
                    : "Human decision gate before any fix PR"
                }
              />
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {lastPublication ? (
                <div className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Fix pull request</span>
                    <a
                      href={lastPublication.pullRequestUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary hover:underline"
                    >
                      #{lastPublication.pullRequestNumber}
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Status</span>
                    <ToneBadge tone={lastPublication.mergedAt ? "success" : "primary"} dot>
                      {lastPublication.mergedAt ? "Merged (tracked)" : "Open draft PR"}
                    </ToneBadge>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Branch</span>
                    <span className="truncate font-mono text-[11px]" title={lastPublication.branch}>
                      {lastPublication.branch}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Commit</span>
                    <span className="font-mono">{shortSha(lastPublication.commitSha)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Published</span>
                    <span className="tabular-nums">{formatDateTime(lastPublication.publishedAt)}</span>
                  </div>
                  {lastPublication.mergedAt ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Merged</span>
                      <span className="tabular-nums">{formatDateTime(lastPublication.mergedAt)}</span>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {job.approval.approvedBy ? (
                <div className="rounded-lg border border-success/25 bg-success/8 p-3 text-xs">
                  <p className="font-medium text-foreground">Approved by {job.approval.approvedBy}</p>
                  {job.approval.approvedAt ? (
                    <p className="mt-0.5 text-muted-foreground tabular-nums">{formatDateTime(job.approval.approvedAt)}</p>
                  ) : null}
                  {job.approval.note ? <p className="mt-1 leading-relaxed text-muted-foreground">{job.approval.note}</p> : null}
                </div>
              ) : null}
              {job.approval.rejectedBy ? (
                <div className="rounded-lg border border-critical/25 bg-critical/8 p-3 text-xs">
                  <p className="font-medium text-foreground">Rejected by {job.approval.rejectedBy}</p>
                  {job.approval.rejectedAt ? (
                    <p className="mt-0.5 text-muted-foreground tabular-nums">{formatDateTime(job.approval.rejectedAt)}</p>
                  ) : null}
                  {job.approval.note ? <p className="mt-1 leading-relaxed text-muted-foreground">{job.approval.note}</p> : null}
                </div>
              ) : null}

              <RemediationActions
                jobId={job.id}
                jobState={job.state}
                findingTitle={job.finding.title}
                repository={job.repository}
                targetBranch={job.targetBranch}
                approvedBy={job.approval.approvedBy}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading title="Job timeline" description="Every state transition recorded by the pipeline" />
            </CardHeader>
            <CardContent>
              <RemediationTimeline history={job.history} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionHeading title="Safety & policy" description="Constraints enforced by the remediation policy" />
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2">
                {SAFETY_RULES.map((rule) => (
                  <li key={rule} className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                    <LockIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
                    {rule}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
