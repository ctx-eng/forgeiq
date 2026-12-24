import type { Metadata } from "next";
import Link from "next/link";
import {
  CheckCheckIcon,
  CircleCheckIcon,
  GitPullRequestArrowIcon,
  HistoryIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { RemediationQueue } from "@/components/remediation/remediation-queue";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Fix Queue" };

export default async function RemediationPage() {
  const jobs = await getForgeIQApi().listRemediationJobs();

  const validated = jobs.filter((job) => job.state === "validated");
  const approved = jobs.filter((job) => job.state === "approved");
  const inProgress = jobs.filter((job) => ["planned", "patch-generated", "validating"].includes(job.state));
  const escalated = jobs.filter((job) => job.state === "escalated");
  const published = jobs.filter((job) => job.state === "published");

  const stats = [
    { label: "Awaiting approval", value: validated.length, hint: "Validated patches waiting on a human", icon: CheckCheckIcon, href: "/app/remediation" },
    { label: "Approved to publish", value: approved.length, hint: "Approved, draft PR not yet opened", icon: GitPullRequestArrowIcon, href: "/app/remediation" },
    { label: "In progress", value: inProgress.length, hint: "Planned, generating, or validating", icon: CircleCheckIcon, href: "/app/remediation" },
    { label: "Escalated", value: escalated.length, hint: "Malware — needs security owner", icon: ShieldAlertIcon, href: "/app/remediation" },
    { label: "Published fix PRs", value: published.length, hint: "Draft PRs created after approval", icon: HistoryIcon, href: "/app/remediation/pull-requests" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Remediation"
        title="Fix queue"
        description="Validated patches from the AI remediation pipeline, each bound to the original finding and commit, with independent review and human approval before publishing."
        meta={
          <>
            <DemoBadge />
            <span>{jobs.length} remediation jobs in the demo snapshot</span>
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/remediation/history">
                <HistoryIcon data-icon="inline-start" aria-hidden />
                Remediation history
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/app/settings/policies/security">Security policy</Link>
            </Button>
          </>
        }
      />
      <DemoNotice compact>
        Demo data — remediation jobs mirror the <span className="font-mono">RemediationJob</span> state machine
        (planned → patch-generated → validating → validated → approved → published). Approval buttons in this demo never
        record an audit event or create a GitHub PR.
      </DemoNotice>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.label} href={stat.href} className="group rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card className="h-full gap-2 py-4 transition-shadow group-hover:ring-primary/30">
                <CardHeader className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
                  <Icon className="size-4 text-muted-foreground" aria-hidden />
                </CardHeader>
                <CardContent className="flex flex-col gap-0.5">
                  <span className="text-2xl font-semibold tabular-nums">{stat.value}</span>
                  <span className="text-xs leading-relaxed text-muted-foreground">{stat.hint}</span>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {jobs.length === 0 ? (
        <Card className="items-center py-10 text-center">
          <CardContent className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
            <TriangleAlertIcon className="size-5" aria-hidden />
            No remediation jobs exist yet.
          </CardContent>
        </Card>
      ) : (
        <RemediationQueue jobs={jobs} />
      )}
    </div>
  );
}
