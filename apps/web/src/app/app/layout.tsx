import { AppShell } from "@/components/shell/app-shell";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import type { NavCountKey } from "@/lib/navigation";

const PENDING_STATES = new Set(["planned", "patch-generated", "validating", "validated", "approved"]);

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const api = getForgeIQApi();
  const [organizations, repositories, pullRequests, overview, jobs, dashboard, searchItems, notifications] =
    await Promise.all([
      api.getOrganizations(),
      api.getRepositories(),
      api.listPullRequests(),
      api.getSecurityOverview(),
      api.listRemediationJobs(),
      api.getDashboard(),
      api.getSearchIndex(),
      api.getNotifications(),
    ]);

  const counts: Record<NavCountKey, number> = {
    openPullRequests: pullRequests.filter((pr) => pr.state === "open" || pr.state === "draft").length,
    openFindings: overview.openFindings,
    pendingJobs: jobs.filter((job) => PENDING_STATES.has(job.state)).length,
    pendingApprovals: dashboard.pendingApprovals.length,
  };

  return (
    <AppShell
      organizations={organizations.map((org) => ({
        id: org.id,
        name: org.name,
        plan: org.plan,
        initials: org.initials,
        repositoryCount: org.repositoryCount,
      }))}
      repositories={repositories.map((repo) => ({
        id: repo.id,
        name: repo.name,
        fullName: repo.fullName,
        openFindings: repo.openFindings,
        openPullRequests: repo.openPullRequests,
        securityStatus: repo.securityStatus,
      }))}
      counts={counts}
      searchItems={searchItems}
      notifications={notifications}
    >
      {children}
    </AppShell>
  );
}
