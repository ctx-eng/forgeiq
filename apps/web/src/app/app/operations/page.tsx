import type { Metadata } from "next";
import { headers } from "next/headers";
import { ActivityIcon, ClockIcon, HeartPulseIcon, ListChecksIcon, SkullIcon, TimerOffIcon, WrenchIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { PageHeader, SectionHeading } from "@/components/shared/page";
import { ToneBadge } from "@/components/shared/badges";
import { DataSourceBadge, LiveNotice, UnavailablePanel } from "@/components/operations/data-source-badge";
import { QueueTable } from "@/components/operations/queue-table";
import { ForgeIQServiceError, hasPermission, resolvePrincipal } from "@/lib/forgeiq";
import { getPlatformStatus } from "@/lib/forgeiq/services/dashboard";
import { getQueueOverview, listQueueJobs, type QueueJobState, type QueueOverview } from "@/lib/forgeiq/services/operations";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Operations" };
export const dynamic = "force-dynamic";

const QUEUE_STATES: readonly QueueJobState[] = ["queued", "leased", "completed", "dead_letter"];
const PAGE_SIZE = 25;

interface OperationsSearchParams {
  state?: string;
  q?: string;
  page?: string;
}

function parseState(value: string | undefined): QueueJobState | null {
  return value && (QUEUE_STATES as readonly string[]).includes(value) ? (value as QueueJobState) : null;
}

function parseQueryText(value: string | undefined): string {
  if (!value) return "";
  return value.trim().slice(0, 200);
}

function parsePage(value: string | undefined): number {
  const parsed = Number(value ?? "1");
  return Number.isSafeInteger(parsed) && parsed > 0 ? Math.min(parsed, 10_000) : 1;
}

function MetricTile({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
  tone?: "critical" | "warning" | "success";
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="flex items-start justify-between gap-3">
        <CardDescription className="text-xs font-medium text-muted-foreground">{label}</CardDescription>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground ring-1 ring-border [&_svg]:size-4">
          {icon}
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <span
          className={
            tone === "critical"
              ? "text-2xl font-semibold tracking-tight text-critical tabular-nums"
              : tone === "warning"
                ? "text-2xl font-semibold tracking-tight text-warning tabular-nums"
                : tone === "success"
                  ? "text-2xl font-semibold tracking-tight text-success tabular-nums"
                  : "text-2xl font-semibold tracking-tight tabular-nums"
          }
        >
          {value}
        </span>
        <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function WorkerHealthCard({ overview }: { overview: QueueOverview }) {
  const known = overview.workers.health === "healthy";
  return (
    <Card className="h-full">
      <CardHeader>
        <SectionHeading
          title="Worker health"
          description={`Heartbeats observed within the last ${overview.workers.windowSeconds}s`}
          action={
            known ? (
              <ToneBadge tone="success" dot>
                Healthy
              </ToneBadge>
            ) : (
              <ToneBadge tone="neutral" dot>
                Unknown
              </ToneBadge>
            )
          }
        />
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-xs">
        {known ? (
          <p className="leading-relaxed text-muted-foreground">
            {overview.workers.active} worker{overview.workers.active === 1 ? "" : "s"} reported a heartbeat inside the
            window. Recent heartbeats:
          </p>
        ) : (
          <p className="leading-relaxed text-muted-foreground">
            No worker has sent a heartbeat inside the window. Worker health is reported as{" "}
            <span className="font-medium text-foreground">UNKNOWN</span> — it is never inferred from the database
            connection alone.
          </p>
        )}
        {overview.workers.records.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {overview.workers.records.map((worker) => (
              <li key={worker.workerId} className="flex items-center justify-between gap-2">
                <span className="truncate font-mono">{worker.workerId}</span>
                <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                  {worker.active ? "active" : "stale"}
                  <span className="tabular-nums">{formatDateTime(worker.lastSeenAt)}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">No worker has ever written a heartbeat row.</p>
        )}
        <p className="border-t pt-3 leading-relaxed text-muted-foreground">
          Queue health is shown separately. A reachable PostgreSQL connection says nothing about whether a worker
          process is running.
        </p>
      </CardContent>
    </Card>
  );
}

export default async function OperationsPage({
  searchParams,
}: {
  searchParams: Promise<OperationsSearchParams>;
}) {
  const params = await searchParams;
  const stateFilter = parseState(params.state);
  const query = parseQueryText(params.q);
  const page = parsePage(params.page);

  const status = await getPlatformStatus();
  const headerMeta = (
    <>
      <DataSourceBadge source={status.capabilities.operations === "live" ? "live" : "unavailable"} />
      <span>Durable GitHub review queue persisted in ForgeIQ PostgreSQL</span>
    </>
  );

  if (status.capabilities.operations !== "live") {
    const configured = status.database.configured;
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          eyebrow="Operations"
          title="Operations Center"
          description="Monitor the PostgreSQL-backed GitHub review queue, worker heartbeats, and dead-letter replay."
          meta={headerMeta}
        />
        <UnavailablePanel
          title={configured ? "ForgeIQ PostgreSQL is not reachable" : "Live queue telemetry is not configured"}
          description={
            configured
              ? "FORGEIQ_POSTGRES_URL is set, but the database did not respond to the health check. Queue metrics stay unavailable until it recovers."
              : "This console reads the real ForgeIQ review queue and worker heartbeat tables. No database connection is configured in this deployment, so no queue values are shown."
          }
          steps={
            configured
              ? ["Check that the PostgreSQL instance is running and reachable from this deployment."]
              : [
                  "Set FORGEIQ_POSTGRES_URL (or DATABASE_URL) to the ForgeIQ PostgreSQL connection string in Settings → Vars.",
                  "Apply the migrations in packages/github/migrations (001–003) and the remediation/security store tables.",
                  "Reload this page. Queue metrics and worker health appear once the tables are reachable.",
                ]
          }
        />
      </div>
    );
  }

  const requestHeaders = new Headers(Array.from((await headers()).entries()));
  const principal = await resolvePrincipal(new Request("http://forgeiq.local/app/operations", { headers: requestHeaders }));
  if (!principal || !hasPermission(principal, "queue:read")) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          eyebrow="Operations"
          title="Operations Center"
          description="Monitor the PostgreSQL-backed GitHub review queue, worker heartbeats, and dead-letter replay."
          meta={headerMeta}
        />
        <UnavailablePanel
          title="Authentication is required"
          description="No identity provider is configured for this production deployment, so queue data is not exposed. ForgeIQ does not ship production user accounts yet."
        />
      </div>
    );
  }

  const canReplay = hasPermission(principal, "queue:replay");

  try {
    const [overview, jobPage] = await Promise.all([
      getQueueOverview(),
      listQueueJobs({
        ...(stateFilter ? { state: stateFilter } : {}),
        ...(query ? { search: query } : {}),
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      }),
    ]);
    const totalPages = Math.max(1, Math.ceil(jobPage.total / PAGE_SIZE));
    const oldestQueued = overview.oldestQueuedAgeSeconds > 0 ? formatDuration(overview.oldestQueuedAgeSeconds * 1000) : "—";

    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          eyebrow="Operations"
          title="Operations Center"
          description="Operational state of the durable GitHub review queue and its workers, read directly from ForgeIQ PostgreSQL."
          meta={
            <>
              {headerMeta}
              <span>Checked {formatDateTime(overview.checkedAt)}</span>
            </>
          }
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricTile label="Queue backlog" value={formatNumber(overview.queued)} hint="Jobs waiting for a worker" icon={<ListChecksIcon aria-hidden />} />
          <MetricTile label="Active jobs" value={formatNumber(overview.active)} hint="Leased by a worker right now" icon={<ActivityIcon aria-hidden />} />
          <MetricTile label="Completed jobs" value={formatNumber(overview.completed)} hint="Acknowledged review runs" icon={<HeartPulseIcon aria-hidden />} tone="success" />
          <MetricTile
            label="Dead-letter jobs"
            value={formatNumber(overview.deadLetters)}
            hint="Exhausted retries — inspect to replay"
            icon={<SkullIcon aria-hidden />}
            tone={overview.deadLetters > 0 ? "critical" : undefined}
          />
          <MetricTile label="Retried jobs" value={formatNumber(overview.retried)} hint="Jobs with more than one attempt" icon={<WrenchIcon aria-hidden />} />
          <MetricTile
            label="Expired leases"
            value={formatNumber(overview.expiredLeases)}
            hint="Leases past their expiry without an ack"
            icon={<TimerOffIcon aria-hidden />}
            tone={overview.expiredLeases > 0 ? "warning" : undefined}
          />
          <MetricTile
            label="Processing failures"
            value={formatNumber(overview.failures)}
            hint="Jobs carrying a last failure code"
            icon={<ClockIcon aria-hidden />}
            tone={overview.failures > 0 ? "warning" : undefined}
          />
          <MetricTile label="Oldest queued job" value={oldestQueued} hint="Age of the longest-waiting queued job" icon={<ClockIcon aria-hidden />} />
        </div>

        <WorkerHealthCard overview={overview} />

        <div className="flex flex-col gap-2">
          <SectionHeading
            title="Review queue"
            description="Select a job to inspect its delivery, lease, attempts, and failure code. Replay is available for dead-letter jobs only."
          />
          <QueueTable
            jobs={jobPage.jobs}
            total={jobPage.total}
            page={Math.min(page, totalPages)}
            totalPages={totalPages}
            stateFilter={stateFilter}
            query={query}
            canReplay={canReplay}
          />
        </div>

        <LiveNotice>
          Queue rows come from <span className="font-mono">forgeiq_github_review_jobs</span>, worker heartbeats from{" "}
          <span className="font-mono">forgeiq_github_review_workers</span>, and replay actions reuse{" "}
          <span className="font-mono">PostgresGitHubReviewQueue.requeueDeadLetter</span>. Replays are authorized on the
          server and recorded in the platform audit log.
        </LiveNotice>
      </div>
    );
  } catch (error) {
    const message =
      error instanceof ForgeIQServiceError
        ? error.message
        : "The queue could not be read from PostgreSQL.";
    return (
      <div className="flex flex-col gap-5">
        <PageHeader eyebrow="Operations" title="Operations Center" meta={headerMeta} />
        <UnavailablePanel
          title="Queue telemetry is unavailable"
          description={message}
          steps={["Apply the ForgeIQ migrations in packages/github/migrations and reload this page."]}
        />
      </div>
    );
  }
}
