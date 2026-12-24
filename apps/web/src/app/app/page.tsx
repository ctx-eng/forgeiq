import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRightIcon,
  FolderTreeIcon,
  GitPullRequestIcon,
  ScanSearchIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MetricCard, PageHeader, SectionHeading, DemoBadge } from "@/components/shared/page";
import {
  ChartLegendInline,
  FindingsByCategoryList,
  FindingsBySeverityChart,
  RemediationTrendChart,
  RepositoryRiskList,
  ReviewActivityChart,
} from "@/components/dashboard/dashboard-charts";
import {
  CriticalFindingsCard,
  EngineeringActivityCard,
  PendingApprovalsCard,
  RecentPullRequestsCard,
  RecentReviewsCard,
  RepositoryHealthCard,
  ScopeSummary,
} from "@/components/dashboard/dashboard-sections";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Dashboard" };

const METRIC_ICONS: Record<string, React.ReactNode> = {
  repositories: <FolderTreeIcon aria-hidden />,
  "open-prs": <GitPullRequestIcon aria-hidden />,
  reviews: <ScanSearchIcon aria-hidden />,
  critical: <ShieldAlertIcon aria-hidden />,
  security: <ShieldCheckIcon aria-hidden />,
  remediation: <WrenchIcon aria-hidden />,
};

export default async function DashboardPage() {
  const data = await getForgeIQApi().getDashboard();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Overview"
        title="Good morning, Engineering Team"
        description="Here's the latest intelligence across your repositories."
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/pull-requests">
                <GitPullRequestIcon data-icon="inline-start" aria-hidden />
                Review pull requests
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/app/remediation">
                <WrenchIcon data-icon="inline-start" aria-hidden />
                Open fix queue
              </Link>
            </Button>
          </>
        }
        meta={
          <>
            <DemoBadge />
            <span>Snapshot generated for this preview · findings, reviews, and remediation jobs are fixture records</span>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {data.metrics.map((metric) => (
          <MetricCard key={metric.id} metric={metric} icon={METRIC_ICONS[metric.id] ?? <ScanSearchIcon aria-hidden />} />
        ))}
      </div>

      <ScopeSummary />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <SectionHeading
              title="Review activity"
              description="AI reviews completed and findings reported over the last 14 days"
              action={<ChartLegendInline />}
            />
          </CardHeader>
          <CardContent>
            <ReviewActivityChart data={data.reviewActivity} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading title="Findings by severity" description="Open security findings" />
          </CardHeader>
          <CardContent>
            <FindingsBySeverityChart data={data.findingsBySeverity} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <SectionHeading title="Findings by category" description="Open security findings grouped by source type" />
          </CardHeader>
          <CardContent>
            <FindingsByCategoryList data={data.findingsByCategory} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading title="Repository risk overview" description="Risk score weights open findings by severity" />
          </CardHeader>
          <CardContent>
            <RepositoryRiskList data={data.repositoryRisk} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading title="Remediation success trends" description="Validated patches and published fix PRs per week" />
          </CardHeader>
          <CardContent>
            <RemediationTrendChart data={data.remediationTrend} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RecentPullRequestsCard pullRequests={data.recentPullRequests} />
        </div>
        <CriticalFindingsCard findings={data.criticalFindings} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <PendingApprovalsCard jobs={data.pendingApprovals} />
        <RecentReviewsCard reviews={data.recentReviews} />
        <RepositoryHealthCard repositories={data.repositoryHealth} />
      </div>

      <EngineeringActivityCard events={data.recentActivity} />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
        <span>
          Metrics are computed from typed review, security, and remediation records in the demo provider.
        </span>
        <Button variant="ghost" size="xs" asChild>
          <Link href="/onboarding">
            Connect a real GitHub organization
            <ArrowRightIcon data-icon="inline-end" aria-hidden />
          </Link>
        </Button>
      </div>
    </div>
  );
}
