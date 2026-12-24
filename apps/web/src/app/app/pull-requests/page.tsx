import type { Metadata } from "next";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { PrInbox } from "@/components/pull-requests/pr-inbox";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Pull Requests" };

export default async function PullRequestsPage() {
  const api = getForgeIQApi();
  const [pullRequests, repositories] = await Promise.all([api.listPullRequests(), api.getRepositories()]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Code"
        title="Pull request inbox"
        description="Every pull request across connected repositories with AI review status, risk assessment, and CI signal."
        meta={
          <>
            <DemoBadge />
            <span>
              {pullRequests.length} pull requests · {repositories.length} repositories in the demo snapshot
            </span>
          </>
        }
      />
      <DemoNotice compact />
      <PrInbox
        pullRequests={pullRequests}
        repositories={repositories.map((repo) => ({ id: repo.id, name: repo.name, fullName: repo.fullName }))}
      />
    </div>
  );
}
