import type { Metadata } from "next";
import Link from "next/link";
import { NetworkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { RepositoryCard } from "@/components/repositories/repository-card";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Repositories" };

export default async function RepositoriesPage() {
  const repositories = await getForgeIQApi().getRepositories();

  const analyzed = repositories.filter((repo) => repo.analysisLanguages.length > 0);
  const openFindings = repositories.reduce((total, repo) => total + repo.openFindings, 0);
  const averageHealth = Math.round(repositories.reduce((total, repo) => total + repo.healthScore, 0) / Math.max(1, repositories.length));
  const metadataOnly = repositories.length - analyzed.length;

  const stats = [
    { label: "Connected repositories", value: repositories.length, hint: `${analyzed.length} indexed for code review` },
    { label: "Open findings", value: openFindings, hint: "Across all connected repositories" },
    { label: "Average health", value: averageHealth, hint: "Health score weights findings by severity" },
    { label: "Metadata-only", value: metadataOnly, hint: "Language set not analyzable by the review engine" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Code"
        title="Repository explorer"
        description="Every connected repository with indexing coverage, language distribution, security posture, and health score."
        meta={
          <>
            <DemoBadge />
            <span>{repositories.length} repositories from the demo provider</span>
          </>
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/app/intelligence">
              <NetworkIcon data-icon="inline-start" aria-hidden />
              Repository intelligence
            </Link>
          </Button>
        }
      />
      <DemoNotice compact />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className="text-2xl font-semibold tabular-nums">{stat.value}</span>
              <span className="text-xs text-muted-foreground">{stat.hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {repositories.map((repository) => (
          <li key={repository.id}>
            <RepositoryCard repository={repository} />
          </li>
        ))}
      </ul>
    </div>
  );
}
