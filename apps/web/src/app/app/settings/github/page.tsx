import type { Metadata } from "next";
import Link from "next/link";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  GitBranchIcon,
  KeyRoundIcon,
  LockIcon,
  RefreshCwIcon,
  WebhookIcon,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DemoBadge, DemoNotice, PageHeader, SectionHeading } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import { ToneBadge } from "@/components/shared/badges";
import { GitHubMark } from "@/components/shell/logo";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "GitHub Integration" };

const REQUIRED_ENV = [
  "GITHUB_APP_ID",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_WEBHOOK_SECRET",
  "FORGEIQ_WEBHOOK_BASE_URL",
];

export default async function GitHubIntegrationPage() {
  const github = await getForgeIQApi().getGitHubIntegration();
  const selectedCount = github.repositories.filter((repo) => repo.selected).length;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Settings"
        title="GitHub integration"
        description="GitHub App installation state, granted permissions, webhook health, repository selection, and security alert sync schedule."
        meta={
          <>
            <DemoBadge />
            <span>
              App <span className="font-mono">{github.appSlug}</span> · account {github.account} ·{" "}
              {github.mode === "demo-fixture" ? "fixture connection" : "GitHub App"}
            </span>
          </>
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/onboarding">Setup guide</Link>
          </Button>
        }
      />

      <Alert>
        <CircleAlertIcon aria-hidden />
        <AlertTitle>No GitHub App installation is confirmed</AlertTitle>
        <AlertDescription>
          Installation state comes from the ForgeIQ backend. In this environment the backend is not connected, so the
          values below are fixture records: no installation exists, no webhook has been delivered, and no repository is
          synced. ForgeIQ never reports an installation as complete without backend confirmation.
        </AlertDescription>
      </Alert>
      <DemoNotice compact />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <SectionHeading
              title="App installation"
              description="Identity and repository access for the GitHub App"
              action={
                <ToneBadge tone={github.connected ? "success" : "high"} dot>
                  {github.connected ? "Connected" : "Not connected (demo fixture)"}
                </ToneBadge>
              }
            />
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-start gap-3 rounded-lg border bg-background/60 p-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                <GitHubMark className="size-5" />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium">github.com/apps/{github.appSlug}</span>
                <span className="text-xs text-muted-foreground">
                  Installed on <span className="font-medium text-foreground">{github.account}</span> · repository selection:{" "}
                  {github.repositorySelection === "all" ? "all repositories" : `${selectedCount} selected repositories`}
                </span>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Installation ID</dt>
                <dd className="mt-0.5 font-mono">{github.installationId ?? "— not installed"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Installed at</dt>
                <dd className="mt-0.5 tabular-nums">{github.installedAt ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Repository selection</dt>
                <dd className="mt-0.5">{github.repositorySelection === "selected" ? "Selected repositories" : "All repositories"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Connection source</dt>
                <dd className="mt-0.5">{github.mode === "demo-fixture" ? "Demo fixture (web provider)" : "GitHub App API"}</dd>
              </div>
            </dl>
            <div className="rounded-lg border border-dashed bg-muted/25 p-3">
              <h3 className="flex items-center gap-1.5 text-xs font-medium">
                <LockIcon className="size-3.5" aria-hidden />
                Server-side configuration required before installation
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                These values are read by the ForgeIQ backend only. They are never exposed to the browser, logged, or stored
                in project files:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {REQUIRED_ENV.map((name) => (
                  <code key={name} className="rounded-md border bg-background px-1.5 py-0.5 font-mono text-[10px]">
                    {name}
                  </code>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <SectionHeading
              title="Webhook health"
              description="Delivery endpoint and recent delivery signal"
              action={
                <ToneBadge tone={github.webhook.health === "healthy" ? "success" : github.webhook.health === "degraded" ? "high" : "neutral"} dot>
                  {github.webhook.health === "healthy" ? "Healthy" : github.webhook.health === "degraded" ? "Degraded" : "Not configured"}
                </ToneBadge>
              }
            />
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="rounded-lg border bg-background/60 p-3">
              <div className="text-[11px] text-muted-foreground">Webhook URL</div>
              <div className="mt-1 font-mono text-xs break-all">{github.webhook.url}</div>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Signing secret</dt>
                <dd className="mt-0.5 flex items-center gap-1.5">
                  {github.webhook.secretConfigured ? (
                    <>
                      <CircleCheckIcon className="size-3.5 text-success" aria-hidden /> Configured
                    </>
                  ) : (
                    <>
                      <CircleXIcon className="size-3.5 text-critical" aria-hidden /> Missing
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Last delivery</dt>
                <dd className="mt-0.5">
                  {github.webhook.lastDeliveryAt ? <TimeAgo iso={github.webhook.lastDeliveryAt} /> : "Never"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Deliveries (24h)</dt>
                <dd className="mt-0.5 tabular-nums">{github.webhook.deliveriesLast24h}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Failed (24h)</dt>
                <dd className={cn("mt-0.5 tabular-nums", github.webhook.failedLast24h > 0 && "text-critical")}>
                  {github.webhook.failedLast24h}
                </dd>
              </div>
            </dl>
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Delivery success rate</span>
                <span className="tabular-nums">
                  {github.webhook.health === "not-configured"
                    ? "n/a"
                    : `${Math.round(((github.webhook.deliveriesLast24h - github.webhook.failedLast24h) / Math.max(1, github.webhook.deliveriesLast24h)) * 100)}%`}
                </span>
              </div>
              <Progress
                value={
                  github.webhook.health === "not-configured"
                    ? 0
                    : ((github.webhook.deliveriesLast24h - github.webhook.failedLast24h) / Math.max(1, github.webhook.deliveriesLast24h)) * 100
                }
                aria-label="Webhook delivery success rate"
                className="h-1.5"
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <WebhookIcon className="size-3.5" aria-hidden />
                Subscribed events
              </div>
              <div className="flex flex-wrap gap-1.5">
                {github.events.map((event) => (
                  <span key={event} className="rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px]">
                    {event}
                  </span>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <SectionHeading
              title="Granted permissions"
              description="Read access to alerts is separated from write access used to publish fix PRs"
            />
          </CardHeader>
          <CardContent>
            <div className="w-full overflow-x-auto">
              <Table className="min-w-[520px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Permission</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Why ForgeIQ needs it</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {github.permissions.map((permission) => (
                    <TableRow key={permission.name}>
                      <TableCell className="text-xs font-medium">{permission.name}</TableCell>
                      <TableCell>
                        <ToneBadge tone={permission.level === "write" ? "high" : "neutral"}>
                          {permission.level}
                        </ToneBadge>
                      </TableCell>
                      <TableCell className="text-xs leading-relaxed whitespace-normal text-muted-foreground">
                        {permission.reason}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <SectionHeading
              title="Security alert sync"
              description="Scheduled sync of provider alerts and malware feeds"
              action={
                <ToneBadge tone={github.sync.securitySyncEnabled ? "success" : "neutral"} dot>
                  {github.sync.securitySyncEnabled ? "Enabled" : "Disabled"}
                </ToneBadge>
              }
            />
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-xs">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <div>
                <dt className="text-muted-foreground">Interval</dt>
                <dd className="mt-0.5 flex items-center gap-1 font-medium tabular-nums">
                  <ClockIcon className="size-3.5" aria-hidden />
                  every {github.sync.intervalMinutes} min
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Last sync</dt>
                <dd className="mt-0.5">
                  {github.sync.lastSyncAt ? <TimeAgo iso={github.sync.lastSyncAt} /> : "Never"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Last status</dt>
                <dd className="mt-0.5">
                  <ToneBadge
                    tone={
                      github.sync.lastSyncStatus === "success"
                        ? "success"
                        : github.sync.lastSyncStatus === "partial"
                          ? "high"
                          : github.sync.lastSyncStatus === "failed"
                            ? "critical"
                            : "neutral"
                    }
                  >
                    {github.sync.lastSyncStatus}
                  </ToneBadge>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">New findings last sync</dt>
                <dd className="mt-0.5 font-medium tabular-nums">{github.sync.findingsCreatedLastSync}</dd>
              </div>
            </dl>
            <div>
              <div className="mb-1.5 text-[11px] text-muted-foreground">Providers in the sync schedule</div>
              <div className="flex flex-wrap gap-1.5">
                {github.sync.providers.map((provider) => (
                  <span key={provider} className="rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px]">
                    {provider}
                  </span>
                ))}
              </div>
            </div>
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
              <KeyRoundIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
              Sync credentials are configured per deployment (read-only token or scoped installation) and never logged.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <SectionHeading
              title="Repositories"
              description="Repositories available to the installation and their sync state"
              action={
                <Button variant="ghost" size="xs" asChild>
                  <Link href="/app/repositories">Repository explorer</Link>
                </Button>
              }
            />
          </CardHeader>
          <CardContent>
            <div className="w-full overflow-x-auto">
              <Table className="min-w-[460px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Repository</TableHead>
                    <TableHead>Selected</TableHead>
                    <TableHead className="hidden sm:table-cell">Default branch</TableHead>
                    <TableHead className="text-right">Last synced</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {github.repositories.map((repo) => (
                    <TableRow key={repo.fullName}>
                      <TableCell className="text-xs font-medium">{repo.fullName}</TableCell>
                      <TableCell>
                        {repo.selected ? (
                          <span className="inline-flex items-center gap-1 text-xs text-success">
                            <CircleCheckIcon className="size-3.5" aria-hidden /> included
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CircleXIcon className="size-3.5" aria-hidden /> not selected
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                          <GitBranchIcon className="size-3" aria-hidden />
                          {repo.defaultBranch}
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {repo.lastSyncedAt ? <TimeAgo iso={repo.lastSyncedAt} /> : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <SectionHeading
              title="Recent synchronization activity"
              description="Webhook deliveries, alert syncs, and fix PR publications reported by the backend"
            />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-0">
              {github.recentActivity.map((activity, index) => (
                <li key={activity.id} className="flex items-start gap-2.5 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                  <span
                    className={cn(
                      "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                      activity.status === "success" && "bg-success/12 text-success",
                      activity.status === "failed" && "bg-critical/12 text-critical",
                      activity.status === "skipped" && "bg-muted text-muted-foreground"
                    )}
                  >
                    <RefreshCwIcon className="size-3.5" aria-hidden />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium capitalize">{activity.kind}</span>
                      <ToneBadge tone={activity.status === "success" ? "success" : activity.status === "failed" ? "critical" : "neutral"}>
                        {activity.status}
                      </ToneBadge>
                      <TimeAgo iso={activity.at} className="ml-auto text-[11px] text-muted-foreground" />
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">{activity.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Fix PR publication policy"
            description="How the GitHub App is allowed to write to repositories"
          />
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border bg-background/60 p-3">
            <div className="text-xs text-muted-foreground">Fix PR publishing</div>
            <div className="mt-1 text-sm font-medium">{github.remediation.fixPrPublishingEnabled ? "Enabled" : "Disabled"}</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Only after a validated patch receives human approval.
            </p>
          </div>
          <div className="rounded-lg border bg-background/60 p-3">
            <div className="text-xs text-muted-foreground">Human approval</div>
            <div className="mt-1 text-sm font-medium">Always required</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              ForgeIQ never merges code; branch protection and review stay with your team.
            </p>
          </div>
          <div className="rounded-lg border bg-background/60 p-3">
            <div className="text-xs text-muted-foreground">Pull request mode</div>
            <div className="mt-1 text-sm font-medium">{github.remediation.draftByDefault ? "Draft by default" : "Ready for review"}</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              The forgeiq/remediation-validation check run is attached to the fix head commit.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
