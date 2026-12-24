"use client";

import * as React from "react";
import { SearchIcon, SearchXIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TimeAgo } from "@/components/shared/display";
import { ToneBadge, type Tone } from "@/components/shared/badges";
import type { AuditAction, AuditEvent } from "@/lib/forgeiq-api/types";

const ACTION_META: Record<AuditAction, { label: string; group: ActionGroup; tone: Tone }> = {
  "review.started": { label: "Review started", group: "review", tone: "primary" },
  "review.completed": { label: "Review completed", group: "review", tone: "primary" },
  "sync.completed": { label: "Security sync", group: "sync", tone: "info" },
  "remediation.created": { label: "Remediation created", group: "remediation", tone: "medium" },
  "patch.validated": { label: "Patch validated", group: "remediation", tone: "success" },
  "job.failed": { label: "Job failed", group: "remediation", tone: "critical" },
  "job.escalated": { label: "Job escalated", group: "remediation", tone: "high" },
  "approval.granted": { label: "Approval granted", group: "approval", tone: "success" },
  "fix-pr.published": { label: "Fix PR published", group: "approval", tone: "success" },
  "finding.dismissed": { label: "Finding dismissed", group: "governance", tone: "low" },
  "policy.updated": { label: "Policy updated", group: "governance", tone: "medium" },
};

type ActionGroup = "review" | "sync" | "remediation" | "approval" | "governance";

const GROUP_OPTIONS: { value: ActionGroup | "all"; label: string }[] = [
  { value: "all", label: "All actions" },
  { value: "review", label: "Review lifecycle" },
  { value: "sync", label: "Security sync" },
  { value: "remediation", label: "Remediation jobs" },
  { value: "approval", label: "Approvals & fix PRs" },
  { value: "governance", label: "Governance" },
];

const ACTOR_OPTIONS = [
  { value: "all", label: "All actors" },
  { value: "user", label: "People" },
  { value: "system", label: "ForgeIQ workers" },
  { value: "github-app", label: "GitHub App" },
] as const;

const PAGE_SIZE = 12;

export function AuditLogViewer({ events }: { events: AuditEvent[] }) {
  const [search, setSearch] = React.useState("");
  const [group, setGroup] = React.useState<ActionGroup | "all">("all");
  const [repository, setRepository] = React.useState("all");
  const [actorType, setActorType] = React.useState<(typeof ACTOR_OPTIONS)[number]["value"]>("all");
  const [page, setPage] = React.useState(0);

  const repositories = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const event of events) {
      map.set(event.repository, event.repository === "organization" ? "Organization" : event.repository);
    }
    return Array.from(map.entries());
  }, [events]);

  const filtered = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return events.filter((event) => {
      const meta = ACTION_META[event.action];
      if (group !== "all" && meta.group !== group) return false;
      if (repository !== "all" && event.repository !== repository) return false;
      if (actorType !== "all" && event.actor.type !== actorType) return false;
      if (!needle) return true;
      return `${event.description} ${event.reference} ${event.actor.name} ${event.repository} ${meta.label} ${Object.values(event.metadata).join(" ")}`
        .toLowerCase()
        .includes(needle);
    });
  }, [actorType, events, group, repository, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const rows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const filtersActive = search.trim().length > 0 || group !== "all" || repository !== "all" || actorType !== "all";

  React.useEffect(() => {
    setPage(0);
  }, [search, group, repository, actorType]);

  const clearFilters = () => {
    setSearch("");
    setGroup("all");
    setRepository("all");
    setActorType("all");
  };

  const groupLabel = GROUP_OPTIONS.find((option) => option.value === group)?.label ?? "All actions";
  const repositoryLabel = repository === "all" ? "All repositories" : (repositories.find(([value]) => value === repository)?.[1] ?? "All repositories");
  const actorLabel = ACTOR_OPTIONS.find((option) => option.value === actorType)?.label ?? "All actors";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <InputGroup className="lg:max-w-sm">
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search actor, action, reference, description…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search audit events"
            />
            {search ? (
              <InputGroupAddon align="inline-end">
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <XIcon className="size-3.5" aria-hidden />
                </button>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <Select value={group} onValueChange={(value) => setGroup(value as ActionGroup | "all")}>
              <SelectTrigger size="sm" className="w-[170px]" aria-label="Filter by action group">
                <SelectValue>{groupLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {GROUP_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select value={repository} onValueChange={setRepository}>
              <SelectTrigger size="sm" className="w-[160px]" aria-label="Filter by repository">
                <SelectValue>{repositoryLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All repositories</SelectItem>
                  {repositories.map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label === "Organization" ? "Organization" : label.split("/")[1] ?? label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select value={actorType} onValueChange={(value) => setActorType(value as (typeof ACTOR_OPTIONS)[number]["value"])}>
              <SelectTrigger size="sm" className="w-[140px]" aria-label="Filter by actor type">
                <SelectValue>{actorLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {ACTOR_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {filtersActive ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <XIcon data-icon="inline-start" aria-hidden />
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>
        <div className="text-xs text-muted-foreground" aria-live="polite">
          {filtered.length} event{filtered.length === 1 ? "" : "s"}
          {filtersActive ? ` matching filters (of ${events.length})` : " · append-only in production · newest first"}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Empty className="rounded-xl border py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No audit events match these filters</EmptyTitle>
            <EmptyDescription>Try clearing filters or searching for a job id, PR number, or actor.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[920px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Repository / reference</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="hidden xl:table-cell">Metadata</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((event) => {
                  const meta = ACTION_META[event.action];
                  return (
                    <TableRow key={event.id}>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        <TimeAgo iso={event.at} />
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-xs font-medium">{event.actor.name}</span>
                          <ToneBadge tone={event.actor.type === "user" ? "info" : event.actor.type === "github-app" ? "neutral" : "primary"}>
                            {event.actor.type === "user" ? "Person" : event.actor.type === "github-app" ? "GitHub App" : "System"}
                          </ToneBadge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <ToneBadge tone={meta.tone} dot>
                          {meta.label}
                        </ToneBadge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="text-muted-foreground">
                          {event.repository === "organization" ? "Organization" : event.repository.split("/")[1]}
                        </div>
                        <div className="font-mono text-[11px]">{event.reference}</div>
                      </TableCell>
                      <TableCell className="max-w-[26rem] text-xs leading-relaxed whitespace-normal text-muted-foreground">
                        {event.description}
                      </TableCell>
                      <TableCell className="hidden xl:table-cell">
                        {Object.keys(event.metadata).length > 0 ? (
                          <div className="flex max-w-[16rem] flex-wrap gap-1">
                            {Object.entries(event.metadata).map(([key, value]) => (
                              <span key={key} className="rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px]">
                                {key}={value}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <div className="flex items-center justify-between gap-2 border-t px-3 py-2.5 text-xs text-muted-foreground">
            <span>
              Page {safePage + 1} of {pageCount} · {filtered.length} events
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="xs" onClick={() => setPage(Math.max(0, safePage - 1))} disabled={safePage === 0}>
                Previous
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
                disabled={safePage >= pageCount - 1}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
