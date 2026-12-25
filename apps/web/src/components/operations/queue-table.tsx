"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { RotateCcwIcon, SearchIcon, RefreshCwIcon, ExternalLinkIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToneBadge, type Tone } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import type { QueueJobRecord, QueueJobState } from "@/lib/forgeiq/services/operations";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATE_TONE: Record<QueueJobState, Tone> = {
  queued: "info",
  leased: "primary",
  completed: "success",
  dead_letter: "critical",
};

const STATE_LABEL: Record<QueueJobState, string> = {
  queued: "Queued",
  leased: "Leased",
  completed: "Completed",
  dead_letter: "Dead-letter",
};

function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 10) : "—";
}

function QueueStateBadge({ job }: { job: QueueJobRecord }) {
  if (job.leaseExpired) {
    return (
      <ToneBadge tone="high" dot>
        Lease expired
      </ToneBadge>
    );
  }
  return (
    <ToneBadge tone={STATE_TONE[job.state]} dot>
      {STATE_LABEL[job.state]}
    </ToneBadge>
  );
}

export interface QueueTableProps {
  jobs: QueueJobRecord[];
  total: number;
  page: number;
  totalPages: number;
  stateFilter: QueueJobState | null;
  query: string;
  canReplay: boolean;
  replayedJobId?: string | null;
}

export function QueueTable({ jobs, total, page, totalPages, stateFilter, query, canReplay }: QueueTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [search, setSearch] = React.useState(query);
  const [refreshing, startRefresh] = React.useTransition();
  const [selected, setSelected] = React.useState<QueueJobRecord | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [replaying, setReplaying] = React.useState(false);
  const [replayError, setReplayError] = React.useState<string | null>(null);

  const buildHref = (updates: Record<string, string | null>): string => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === "") params.delete(key);
      else params.set(key, value);
    }
    const qs = params.toString();
    return qs ? `/app/operations?${qs}` : "/app/operations";
  };

  const applySearch = (event: React.FormEvent) => {
    event.preventDefault();
    router.push(buildHref({ q: search.trim() || null, page: null }));
  };

  const refresh = () => {
    startRefresh(() => router.refresh());
  };

  const openJob = (job: QueueJobRecord) => {
    setSelected(job);
    setConfirming(false);
    setNote("");
    setReplayError(null);
  };

  const replay = async () => {
    if (!selected) return;
    setReplaying(true);
    setReplayError(null);
    try {
      const response = await fetch(`/api/forgeiq/operations/queue/${selected.id}/replay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true, ...(note.trim() ? { note: note.trim() } : {}) }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { data?: QueueJobRecord; error?: { code: string; message: string } }
        | null;
      if (!response.ok || !payload?.data) {
        const message = payload?.error?.message ?? `Replay failed (HTTP ${response.status}).`;
        setReplayError(message);
        toast.error("Job was not replayed", { description: message });
        return;
      }
      toast.success(`Job ${selected.id} re-queued`, {
        description: "The worker will claim it on its next poll. Refresh to see the new state.",
      });
      setSelected(null);
      setConfirming(false);
      startRefresh(() => router.refresh());
    } catch {
      const message = "Network error while contacting the ForgeIQ API.";
      setReplayError(message);
      toast.error("Job was not replayed", { description: message });
    } finally {
      setReplaying(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 border-b sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={applySearch} className="flex items-center gap-2">
              <label className="sr-only" htmlFor="queue-search">
                Search queue jobs
              </label>
              <Input
                id="queue-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Repository, PR title, or delivery id"
                className="h-8 w-64"
              />
              <Button type="submit" variant="outline" size="sm">
                <SearchIcon data-icon="inline-start" aria-hidden />
                Search
              </Button>
            </form>
            <Link
              href={buildHref({ state: null, page: null })}
              className={cn(
                "inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors",
                stateFilter === null ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted"
              )}
              aria-current={stateFilter === null ? "page" : undefined}
            >
              All
            </Link>
            {(Object.keys(STATE_LABEL) as QueueJobState[]).map((state) => (
              <Link
                key={state}
                href={buildHref({ state, page: null })}
                className={cn(
                  "inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors",
                  stateFilter === state ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted"
                )}
                aria-current={stateFilter === state ? "page" : undefined}
              >
                {STATE_LABEL[state]}
              </Link>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground tabular-nums">
              {total} job{total === 1 ? "" : "s"}
            </span>
            <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
              <RefreshCwIcon data-icon="inline-start" className={refreshing ? "animate-spin" : undefined} aria-hidden />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {jobs.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
              <p className="text-sm font-medium">No review jobs match these filters</p>
              <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                {stateFilter || query
                  ? "Clear the filters to see the full queue. The queue only contains GitHub pull-request webhook deliveries seen by the webhook service."
                  : "The durable GitHub review queue is empty. Enqueue a pull-request webhook and its job will appear here."}
              </p>
              {(stateFilter || query) && (
                <Button variant="outline" size="sm" asChild>
                  <Link href="/app/operations">Clear filters</Link>
                </Button>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job</TableHead>
                  <TableHead>Repository</TableHead>
                  <TableHead>PR</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Attempts</TableHead>
                  <TableHead>Worker</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Updated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((job) => (
                  <TableRow
                    key={job.id}
                    onClick={() => openJob(job)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openJob(job);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`Inspect queue job ${job.id}`}
                    className="cursor-pointer outline-none focus-visible:bg-muted/60"
                  >
                    <TableCell className="font-mono text-xs tabular-nums">#{job.id}</TableCell>
                    <TableCell className="max-w-[180px] truncate text-xs">{job.repository ?? "—"}</TableCell>
                    <TableCell className="max-w-[260px] truncate text-xs">
                      {job.pullRequestNumber !== null ? (
                        <span>
                          <span className="font-mono tabular-nums">#{job.pullRequestNumber}</span> {job.pullRequestTitle ?? ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      <QueueStateBadge job={job} />
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{job.attempts}</TableCell>
                    <TableCell className="max-w-[140px] truncate font-mono text-xs">{job.worker ?? "—"}</TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <TimeAgo iso={job.createdAt} />
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <TimeAgo iso={job.updatedAt} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs">
              <span className="text-muted-foreground tabular-nums">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <Button variant="outline" size="xs" asChild disabled={page <= 1}>
                  <Link
                    href={buildHref({ page: String(Math.max(1, page - 1)) })}
                    aria-disabled={page <= 1}
                    tabIndex={page <= 1 ? -1 : undefined}
                  >
                    <ChevronLeftIcon aria-hidden />
                    Previous
                  </Link>
                </Button>
                <Button variant="outline" size="xs" asChild disabled={page >= totalPages}>
                  <Link
                    href={buildHref({ page: String(Math.min(totalPages, page + 1)) })}
                    aria-disabled={page >= totalPages}
                    tabIndex={page >= totalPages ? -1 : undefined}
                  >
                    Next
                    <ChevronRightIcon aria-hidden />
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Sheet open={selected !== null} onOpenChange={(open) => (open ? undefined : setSelected(null))}>
        <SheetContent side="right" className="scrollbar-thin w-full gap-0 overflow-y-auto p-0 sm:max-w-xl">
          {selected ? (
            <>
              <SheetHeader className="gap-2 border-b px-5 pt-5 pb-4">
                <div className="flex items-center gap-2">
                  <QueueStateBadge job={selected} />
                  <span className="font-mono text-xs text-muted-foreground">job #{selected.id}</span>
                </div>
                <SheetTitle className="pr-6 text-base leading-snug text-balance">
                  {selected.pullRequestNumber !== null
                    ? `#${selected.pullRequestNumber} ${selected.pullRequestTitle ?? "Pull request review"}`
                    : "Pull request review job"}
                </SheetTitle>
                <SheetDescription className="text-xs leading-relaxed">
                  {selected.repository ?? "Repository not present in the job payload"}
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-5 px-5 py-4 text-sm">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                  <Detail label="Delivery ID" value={<span className="font-mono break-all">{selected.deliveryId}</span>} />
                  <Detail label="Event action" value={selected.action ?? "—"} />
                  <Detail label="Repository" value={selected.repository ?? "—"} />
                  <Detail
                    label="Pull request"
                    value={
                      selected.pullRequestUrl ? (
                        <a
                          href={selected.pullRequestUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                        >
                          #{selected.pullRequestNumber}
                          <ExternalLinkIcon className="size-3" aria-hidden />
                        </a>
                      ) : (
                        selected.pullRequestNumber !== null ? `#${selected.pullRequestNumber}` : "—"
                      )
                    }
                  />
                  <Detail label="Head commit" value={<span className="font-mono">{shortSha(selected.headSha)}</span>} />
                  <Detail label="Base commit" value={<span className="font-mono">{shortSha(selected.baseSha)}</span>} />
                  <Detail label="Attempts" value={<span className="tabular-nums">{selected.attempts}</span>} />
                  <Detail label="Failure code" value={<span className="font-mono">{selected.failureCode ?? "—"}</span>} />
                  <Detail label="Worker" value={<span className="font-mono">{selected.worker ?? "—"}</span>} />
                  <Detail
                    label="Lease expires"
                    value={selected.leaseExpiresAt ? formatDateTime(selected.leaseExpiresAt) : "—"}
                  />
                  <Detail label="Available at" value={formatDateTime(selected.availableAt)} />
                  <Detail label="Created" value={formatDateTime(selected.createdAt)} />
                  <Detail label="Last updated" value={formatDateTime(selected.updatedAt)} />
                  <Detail label="Completed" value={selected.completedAt ? formatDateTime(selected.completedAt) : "—"} />
                  <Detail
                    label="Dead-lettered"
                    value={selected.deadLetteredAt ? formatDateTime(selected.deadLetteredAt) : "—"}
                  />
                </dl>

                {selected.invalidPayload ? (
                  <p className="rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    The stored job payload could not be parsed. Replay still requeues the row, but the worker may reject
                    the delivery again.
                  </p>
                ) : null}

                <div className="flex flex-col gap-2 border-t pt-4">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Replay history</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    The queue records a cumulative attempt counter and the last failure code per job; it does not keep a
                    per-attempt log. Attempts so far: <span className="font-medium text-foreground">{selected.attempts}</span>
                    {selected.failureCode ? (
                      <>
                        {" "}
                        · last failure <span className="font-mono text-foreground">{selected.failureCode}</span>
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="flex flex-col gap-3 border-t pt-4">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Operational actions</h3>
                  {selected.state !== "dead_letter" ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Only dead-letter jobs can be replayed from the console. Jobs in state{" "}
                      <span className="font-mono text-foreground">{selected.state}</span> are owned by the worker queue
                      lease lifecycle.
                    </p>
                  ) : !canReplay ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Your current role does not include the <span className="font-mono text-foreground">queue:replay</span>{" "}
                      permission, so replay is disabled. Ask an administrator to replay this job.
                    </p>
                  ) : !confirming ? (
                    <>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Replaying resets the attempt counter and moves this job back to <span className="font-mono">queued</span>.
                        The action is authorized on the server and written to the audit log.
                      </p>
                      <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
                        <RotateCcwIcon data-icon="inline-start" aria-hidden />
                        Replay dead-letter job
                      </Button>
                    </>
                  ) : (
                    <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
                      <label htmlFor="replay-note" className="text-xs font-medium">
                        Operator note <span className="font-normal text-muted-foreground">(optional)</span>
                      </label>
                      <Input
                        id="replay-note"
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="Why is this job being replayed?"
                        maxLength={500}
                        className="h-8"
                      />
                      {replayError ? (
                        <p role="alert" className="text-xs text-critical">
                          {replayError}
                        </p>
                      ) : null}
                      <div className="flex items-center gap-2">
                        <Button size="sm" onClick={replay} disabled={replaying}>
                          {replaying ? "Replaying…" : "Confirm replay"}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={replaying}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="min-w-0 text-xs break-words">{value}</dd>
    </div>
  );
}
