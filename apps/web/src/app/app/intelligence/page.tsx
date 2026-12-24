import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, CircleAlertIcon, NetworkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DemoBadge, DemoNotice, PageHeader, SectionHeading } from "@/components/shared/page";
import { SecurityStatusBadge, SeverityBadge, ToneBadge } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { GraphExplorer } from "@/components/repositories/graph-explorer";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { formatDuration, formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Repository Intelligence" };

const SUPPORTED_LANGUAGES = ["TypeScript", "TSX", "JavaScript", "JSX", "Python", "Rust", "Go"];

export default async function IntelligencePage() {
  const api = getForgeIQApi();
  const [repositories, policy] = await Promise.all([api.getRepositories(), api.getReviewPolicy()]);

  const analyzed = repositories.filter((repo) => repo.analysisLanguages.length > 0);
  const metadataOnly = repositories.filter((repo) => repo.analysisLanguages.length === 0);
  const totalFiles = repositories.reduce((total, repo) => total + repo.fileCount, 0);
  const totalTests = repositories.reduce((total, repo) => total + repo.testFileCount, 0);
  const totalUnsupported = repositories.reduce(
    (total, repo) => total + repo.unsupportedFiles.reduce((sum, entry) => sum + entry.count, 0),
    0
  );
  const totalPackages = repositories.reduce((total, repo) => total + repo.workspacePackages.length, 0);
  const graphRepos = repositories
    .filter((repo) => repo.dependencyGraph.nodes.length > 0)
    .map((repo) => ({
      id: repo.id,
      name: repo.name,
      fullName: repo.fullName,
      nodes: repo.dependencyGraph.nodes,
      edges: repo.dependencyGraph.edges,
    }));

  const openViolations = policy.violations.filter((violation) => violation.status === "open");
  const suppressedViolations = policy.violations.filter((violation) => violation.status === "suppressed");

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Code"
        title="Repository intelligence"
        description="What the ForgeIQ indexer actually produced for each repository: supported language adapters, dependency graph, workspace packages, and architecture policy evaluation."
        meta={
          <>
            <DemoBadge />
            <span>
              {repositories.length} repositories · {totalPackages} workspace packages · {graphRepos.length} graphs
            </span>
          </>
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/app/repositories">Repository explorer</Link>
          </Button>
        }
      />

      <DemoNotice compact>
        Demo data — ForgeIQ only claims analysis for languages that have an adapter. Repositories whose languages are not
        supported are marked <span className="font-medium">metadata-only</span> and never shown as analyzed.
      </DemoNotice>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Indexed source files", value: formatNumber(totalFiles), hint: `${formatNumber(totalTests)} test files` },
          { label: "Analyzed repositories", value: `${analyzed.length} / ${repositories.length}`, hint: `${metadataOnly.length} metadata-only` },
          { label: "Workspace packages", value: totalPackages, hint: "Manifests discovered by the indexer" },
          { label: "Unsupported files", value: formatNumber(totalUnsupported), hint: "Counted for coverage only" },
          { label: "Policy violations", value: openViolations.length, hint: `${suppressedViolations.length} suppressed by exemption` },
        ].map((stat) => (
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

      <Card>
        <CardHeader>
          <SectionHeading
            title="Language coverage"
            description="Adapters implemented by @forgeiq/repository-intel and exercised by @forgeiq/reviewer"
          />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {SUPPORTED_LANGUAGES.map((language) => (
              <span key={language} className="tone tone-primary inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium">
                {language}
              </span>
            ))}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Deterministic review rules are written against the TypeScript compiler API and cover TypeScript/JavaScript.
            Python, Rust, and Go are indexed for symbols and dependencies, while AI specialists can review any changed
            file with a supported adapter. Other formats (HCL, YAML, Dockerfile, TOML) are recognized and counted as
            unsupported. {metadataOnly.length > 0 ? `${metadataOnly.map((repo) => repo.name).join(", ")} currently have no analyzable language set.` : ""}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Repository index coverage"
            description="Per-repository index results, cache behaviour, and skipped files"
          />
        </CardHeader>
        <CardContent>
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[960px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Repository</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Analysis adapters</TableHead>
                  <TableHead className="text-right">Files</TableHead>
                  <TableHead className="text-right">Tests</TableHead>
                  <TableHead>Unsupported</TableHead>
                  <TableHead className="text-right">Cache H/M</TableHead>
                  <TableHead className="text-right">Indexed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {repositories.map((repo) => {
                  const supported = repo.analysisLanguages.length > 0;
                  return (
                    <TableRow key={repo.id}>
                      <TableCell>
                        <Link
                          href={`/app/repositories/${repo.id}`}
                          className="text-sm font-medium hover:text-primary hover:underline"
                        >
                          {repo.name}
                        </Link>
                        <div className="text-[11px] text-muted-foreground">{repo.fullName}</div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <ToneBadge tone={supported ? "success" : "high"} dot>
                            {supported ? "Analyzed" : "Metadata-only"}
                          </ToneBadge>
                          <SecurityStatusBadge status={repo.securityStatus} />
                        </div>
                      </TableCell>
                      <TableCell>
                        {supported ? (
                          <div className="flex max-w-[14rem] flex-wrap gap-1">
                            {repo.analysisLanguages.map((language) => (
                              <span key={language} className="rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px]">
                                {language}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">none supported</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{formatNumber(repo.fileCount)}</TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{formatNumber(repo.testFileCount)}</TableCell>
                      <TableCell>
                        {repo.unsupportedFiles.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {repo.unsupportedFiles.map((entry) => (
                              <span key={entry.extension} className="rounded-md border bg-background px-1.5 py-0.5 font-mono text-[10px]">
                                {entry.extension} × {entry.count}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums text-muted-foreground">
                        {repo.cache.hits}/{repo.cache.misses}
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap text-muted-foreground">
                        <div>
                          <TimeAgo iso={repo.lastIndexedAt} />
                        </div>
                        <div className="text-[10px]">{formatDuration(repo.indexDurationMs)}</div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Dependency graph explorer"
            description="Workspace package and module relationships extracted by the indexer · select a node to inspect edges"
            action={<NetworkIcon className="size-4 text-muted-foreground" aria-hidden />}
          />
        </CardHeader>
        <CardContent>
          <GraphExplorer repositories={graphRepos} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Architecture policy evaluation"
            description="Violations with stable identifiers and source evidence from the latest index"
            action={
              <Button variant="ghost" size="xs" asChild>
                <Link href="/app/settings/policies/review">
                  Edit policies
                  <ArrowRightIcon data-icon="inline-end" aria-hidden />
                </Link>
              </Button>
            }
          />
        </CardHeader>
        <CardContent>
          {policy.violations.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
              No architecture policy violations were reported.
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {policy.violations.map((violation) => (
                <li key={`${violation.policyId}-${violation.fingerprint}`} className="rounded-lg border bg-background/60 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <CircleAlertIcon
                        className={violation.status === "open" ? "mt-0.5 size-4 shrink-0 text-critical" : "mt-0.5 size-4 shrink-0 text-muted-foreground"}
                        aria-hidden
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm font-medium">{violation.title}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {violation.policyId} · fingerprint {violation.fingerprint} · {violation.repository}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SeverityBadge severity={violation.severity} />
                      <ToneBadge tone={violation.status === "open" ? "critical" : "neutral"}>
                        {violation.status === "open" ? "Open violation" : "Suppressed by exemption"}
                      </ToneBadge>
                    </div>
                  </div>
                  <p className="mt-2 pl-6 font-mono text-[11px] leading-relaxed text-muted-foreground">{violation.evidence}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
