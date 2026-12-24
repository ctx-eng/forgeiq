"use client";

import * as React from "react";
import { SearchIcon, SearchXIcon, ShieldCheckIcon, XIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { RemediationJobRecord, RemediationState } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";
import { RemediationJobCard } from "./remediation-job-card";

type FilterKey = "active" | "approval" | "in-progress" | "published" | "escalated" | "closed" | "all";

const FILTERS: { key: FilterKey; label: string; states: RemediationState[] }[] = [
  { key: "active", label: "Active", states: ["planned", "patch-generated", "validating", "validated", "approved"] },
  { key: "approval", label: "Awaiting approval", states: ["validated"] },
  { key: "in-progress", label: "In progress", states: ["planned", "patch-generated", "validating", "approved"] },
  { key: "published", label: "Published", states: ["published"] },
  { key: "escalated", label: "Escalated", states: ["escalated"] },
  { key: "closed", label: "Failed & rejected", states: ["failed", "rejected"] },
  { key: "all", label: "All jobs", states: [] },
];

export function RemediationQueue({ jobs }: { jobs: RemediationJobRecord[] }) {
  const [filter, setFilter] = React.useState<FilterKey>("active");
  const [search, setSearch] = React.useState("");

  const activeFilter = FILTERS.find((entry) => entry.key === filter) ?? FILTERS[0]!;

  const matchesFilter = React.useCallback(
    (job: RemediationJobRecord, key: FilterKey) => {
      const definition = FILTERS.find((entry) => entry.key === key);
      if (!definition || key === "all") return true;
      return definition.states.includes(job.state);
    },
    []
  );

  const rows = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return jobs
      .filter((job) => matchesFilter(job, filter))
      .filter((job) =>
        needle
          ? `${job.id} ${job.finding.title} ${job.repository} ${job.targetBranch} ${job.patch?.generator ?? ""}`
              .toLowerCase()
              .includes(needle)
          : true
      )
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }, [filter, jobs, matchesFilter, search]);

  const hasSearch = search.trim().length > 0;

  return (
    <div className="flex flex-col gap-4">
      <Alert>
        <ShieldCheckIcon aria-hidden />
        <AlertTitle>Human approval is required before any fix PR is published</AlertTitle>
        <AlertDescription>
          ForgeIQ validates patches in isolation and independently reviews them, then stops at <code className="font-mono text-[11px]">validated</code>.
          A person must approve before a draft PR is opened. Code is never merged automatically, secret findings never
          produce a patch, and malware findings are always escalated.
        </AlertDescription>
      </Alert>

      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter remediation jobs by stage">
            {FILTERS.map((entry) => {
              const count = jobs.filter((job) => matchesFilter(job, entry.key)).length;
              const active = filter === entry.key;
              return (
                <button
                  key={entry.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(entry.key)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "border-primary/40 bg-primary/12 text-primary" : "border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  {entry.label}
                  <span className="text-[10px] tabular-nums opacity-80">{count}</span>
                </button>
              );
            })}
          </div>
          <InputGroup className="sm:max-w-xs">
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search job, finding, repo…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search remediation jobs"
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
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {rows.length} job{rows.length === 1 ? "" : "s"} in <span className="font-medium text-foreground">{activeFilter.label}</span>
          {hasSearch ? ` matching “${search.trim()}”` : ""} · sorted by most recently updated
        </p>
      </div>

      {rows.length === 0 ? (
        <Empty className="rounded-xl border py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No remediation jobs in this view</EmptyTitle>
            <EmptyDescription>
              {hasSearch
                ? "No jobs match your search. Try a job id like J-1041, a repository name, or a finding keyword."
                : "Jobs appear here when a security finding enters the remediation pipeline."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFilter("all");
                setSearch("");
              }}
            >
              Show all jobs
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {rows.map((job) => (
            <li key={job.id}>
              <RemediationJobCard job={job} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
