"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ExternalLinkIcon,
  SearchIcon,
  SearchXIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import type { PaginationState, SortingState } from "@tanstack/react-table";
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from "@tanstack/react-table/legacy";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FindingStatusBadge, SeverityBadge } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { formatDateTime, shortSha } from "@/lib/format";
import type {
  SecurityFindingCategory,
  SecurityFindingRecord,
  SecurityFindingStatus,
  Severity,
} from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

const SEVERITY_RANK: Record<Severity, number> = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };
const SEVERITY_OPTIONS: Severity[] = ["critical", "high", "medium", "low", "info"];
const STATUS_OPTIONS: SecurityFindingStatus[] = [
  "open",
  "triaged",
  "fix-proposed",
  "fix-validated",
  "pr-open",
  "resolved",
  "dismissed",
];
const CATEGORY_LABELS: Record<SecurityFindingCategory, string> = {
  malware: "Malware",
  dependency: "Dependency",
  "code-security": "Code security",
  secret: "Secret",
  "code-quality": "Code quality",
};
const STATUS_LABELS: Record<SecurityFindingStatus, string> = {
  open: "Open",
  triaged: "Triaged",
  "fix-proposed": "Fix proposed",
  "fix-validated": "Fix validated",
  "pr-open": "Fix PR open",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

const COLUMNS: { id: string; label: string; className?: string; sortable?: boolean }[] = [
  { id: "severity", label: "Severity", sortable: true },
  { id: "finding", label: "Finding", sortable: true },
  { id: "repository", label: "Repository", sortable: true, className: "hidden lg:table-cell" },
  { id: "source", label: "Source", sortable: true, className: "hidden xl:table-cell" },
  { id: "location", label: "File / Package", className: "hidden md:table-cell" },
  { id: "confidence", label: "Confidence", sortable: true, className: "hidden sm:table-cell" },
  { id: "status", label: "Status", sortable: true },
  { id: "detected", label: "Detected", sortable: true, className: "text-right" },
];

function locationLabel(finding: SecurityFindingRecord): string {
  const { location } = finding;
  if (location?.path) {
    return location.startLine ? `${location.path}:${location.startLine}` : location.path;
  }
  if (location?.packageName) {
    const affected = finding.evidence.affectedVersion;
    return affected ? `${location.packageName}@${affected}` : location.packageName;
  }
  return "—";
}

export function SecurityFindingsTable({
  findings,
  repositories,
  remediationByFingerprint,
  initialFindingId = null,
  initialSeverity = null,
  fixedCategories,
  showCategoryFilter = true,
}: {
  findings: SecurityFindingRecord[];
  repositories: { id: string; name: string; fullName: string }[];
  remediationByFingerprint: Record<string, string>;
  initialFindingId?: string | null;
  initialSeverity?: string | null;
  fixedCategories?: SecurityFindingCategory[];
  showCategoryFilter?: boolean;
}) {
  const [search, setSearch] = React.useState("");
  const [severityFilter, setSeverityFilter] = React.useState<string>(
    initialSeverity && SEVERITY_OPTIONS.includes(initialSeverity as Severity) ? initialSeverity : "all"
  );
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [providerFilter, setProviderFilter] = React.useState<string>("all");
  const [repositoryFilter, setRepositoryFilter] = React.useState<string>("all");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [sorting, setSorting] = React.useState<SortingState>([{ id: "detected", desc: true }]);
  const [pagination, setPagination] = React.useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [openFindingId, setOpenFindingId] = React.useState<string | null>(initialFindingId);

  const scopedFindings = React.useMemo(
    () => (fixedCategories && fixedCategories.length > 0 ? findings.filter((finding) => fixedCategories.includes(finding.category)) : findings),
    [findings, fixedCategories]
  );

  const providers = React.useMemo(
    () => Array.from(new Map(scopedFindings.map((finding) => [finding.source.provider, finding.source.label])).entries()),
    [scopedFindings]
  );
  const categories = React.useMemo(
    () => Array.from(new Set(scopedFindings.map((finding) => finding.category))),
    [scopedFindings]
  );

  const filteredData = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return scopedFindings.filter((finding) => {
      if (severityFilter !== "all" && finding.severity !== severityFilter) return false;
      if (categoryFilter !== "all" && finding.category !== categoryFilter) return false;
      if (providerFilter !== "all" && finding.source.provider !== providerFilter) return false;
      if (repositoryFilter !== "all" && finding.repository !== repositoryFilter) return false;
      if (statusFilter !== "all" && finding.status !== statusFilter) return false;
      if (!needle) return true;
      return `${finding.title} ${finding.description} ${finding.repository} ${finding.source.label} ${finding.location?.path ?? ""} ${finding.location?.packageName ?? ""} ${finding.evidence.ruleId ?? ""} ${finding.id}`
        .toLowerCase()
        .includes(needle);
    });
  }, [categoryFilter, providerFilter, repositoryFilter, scopedFindings, search, severityFilter, statusFilter]);

  const resetPage = React.useCallback(() => setPagination((prev) => ({ ...prev, pageIndex: 0 })), []);
  React.useEffect(() => {
    resetPage();
  }, [categoryFilter, providerFilter, repositoryFilter, search, severityFilter, statusFilter, resetPage]);

  const filtersActive =
    search.trim().length > 0 ||
    severityFilter !== "all" ||
    (!fixedCategories && categoryFilter !== "all") ||
    providerFilter !== "all" ||
    repositoryFilter !== "all" ||
    statusFilter !== "all";

  const clearFilters = () => {
    setSearch("");
    setSeverityFilter("all");
    setCategoryFilter("all");
    setProviderFilter("all");
    setRepositoryFilter("all");
    setStatusFilter("all");
    setSorting([{ id: "detected", desc: true }]);
  };

  const columns = React.useMemo<LegacyColumnDef<SecurityFindingRecord>[]>(
    () => [
      { id: "severity", accessorFn: (row) => SEVERITY_RANK[row.severity], header: "Severity", sortDescFirst: true },
      { id: "finding", accessorFn: (row) => row.title, header: "Finding" },
      { id: "repository", accessorFn: (row) => row.repository, header: "Repository" },
      { id: "source", accessorFn: (row) => row.source.label, header: "Source" },
      { id: "location", accessorFn: (row) => locationLabel(row), header: "Location" },
      { id: "confidence", accessorFn: (row) => row.confidence, header: "Confidence", sortDescFirst: true },
      { id: "status", accessorFn: (row) => row.status, header: "Status" },
      { id: "detected", accessorFn: (row) => row.firstDetectedAt, header: "Detected" },
    ],
    []
  );

  const table = useLegacyTable({
    data: filteredData,
    columns,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getRowId: (row) => row.id,
    autoResetPageIndex: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const rows = table.getRowModel().rows;
  const pageIndex = table.getState().pagination.pageIndex;
  const pageCount = Math.max(1, table.getPageCount());
  const total = filteredData.length;
  const rangeStart = total === 0 ? 0 : pageIndex * pagination.pageSize + 1;
  const rangeEnd = Math.min(total, (pageIndex + 1) * pagination.pageSize);

  const openFinding = React.useMemo(
    () => findings.find((finding) => finding.id === openFindingId) ?? null,
    [findings, openFindingId]
  );

  const severityLabel =
    severityFilter === "all" ? "All severities" : severityFilter.charAt(0).toUpperCase() + severityFilter.slice(1);
  const categoryLabel = categoryFilter === "all" ? "All categories" : (CATEGORY_LABELS[categoryFilter as SecurityFindingCategory] ?? categoryFilter);
  const providerLabel = providerFilter === "all" ? "All sources" : (providers.find(([id]) => id === providerFilter)?.[1] ?? "All sources");
  const repositoryLabel =
    repositoryFilter === "all"
      ? "All repositories"
      : (repositoryFilter.split("/")[1] ?? repositoryFilter);
  const statusLabel = statusFilter === "all" ? "All statuses" : (STATUS_LABELS[statusFilter as SecurityFindingStatus] ?? "All statuses");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <InputGroup className="lg:max-w-sm">
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search findings, files, packages, rules…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search security findings"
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
            <Select value={severityFilter} onValueChange={setSeverityFilter}>
              <SelectTrigger size="sm" className="w-[140px]" aria-label="Filter by severity">
                <SelectValue>{severityLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All severities</SelectItem>
                  {SEVERITY_OPTIONS.map((severity) => (
                    <SelectItem key={severity} value={severity}>
                      {severity.charAt(0).toUpperCase() + severity.slice(1)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {showCategoryFilter && !fixedCategories ? (
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger size="sm" className="w-[140px]" aria-label="Filter by category">
                  <SelectValue>{categoryLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All categories</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category} value={category}>
                        {CATEGORY_LABELS[category]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            ) : null}
            <Select value={providerFilter} onValueChange={setProviderFilter}>
              <SelectTrigger size="sm" className="w-[160px]" aria-label="Filter by source provider">
                <SelectValue>{providerLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All sources</SelectItem>
                  {providers.map(([provider, label]) => (
                    <SelectItem key={provider} value={provider}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select value={repositoryFilter} onValueChange={setRepositoryFilter}>
              <SelectTrigger size="sm" className="w-[140px]" aria-label="Filter by repository">
                <SelectValue>{repositoryLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All repositories</SelectItem>
                  {repositories.map((repo) => (
                    <SelectItem key={repo.fullName} value={repo.fullName}>
                      {repo.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger size="sm" className="w-[130px]" aria-label="Filter by status">
                <SelectValue>{statusLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All statuses</SelectItem>
                  {STATUS_OPTIONS.map((status) => (
                    <SelectItem key={status} value={status}>
                      {STATUS_LABELS[status]}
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span aria-live="polite">
            Showing {rangeStart}–{rangeEnd} of {total} finding{total === 1 ? "" : "s"}
            {filtersActive ? ` (filtered from ${scopedFindings.length})` : ""}
          </span>
          <span className="hidden sm:inline">Select a row to open the finding detail drawer</span>
        </div>
      </div>

      {total === 0 ? (
        <Empty className="rounded-xl border py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No findings match these filters</EmptyTitle>
            <EmptyDescription>
              {scopedFindings.length === 0
                ? "No findings of this type exist in the demo snapshot."
                : `${scopedFindings.length} finding${scopedFindings.length === 1 ? "" : "s"} exist in this scope. Try widening the filters.`}
            </EmptyDescription>
          </EmptyHeader>
          {filtersActive ? (
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[840px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {COLUMNS.map((column) => {
                    const tableColumn = table.getColumn(column.id);
                    const sorted = tableColumn?.getIsSorted();
                    return (
                      <TableHead
                        key={column.id}
                        aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                        className={cn(column.className, column.id === "detected" && "pr-4")}
                      >
                        {column.sortable && tableColumn ? (
                          <button
                            type="button"
                            onClick={() => tableColumn.toggleSorting()}
                            className={cn(
                              "-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium whitespace-nowrap transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                              sorted ? "text-foreground" : "text-muted-foreground"
                            )}
                            aria-label={`Sort by ${column.label}${sorted === "asc" ? " descending" : " ascending"}`}
                          >
                            {column.label}
                            {sorted === "asc" ? (
                              <ArrowUpIcon className="size-3" aria-hidden />
                            ) : sorted === "desc" ? (
                              <ArrowDownIcon className="size-3" aria-hidden />
                            ) : (
                              <ArrowUpDownIcon className="size-3 opacity-50" aria-hidden />
                            )}
                          </button>
                        ) : (
                          column.label
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const finding = row.original;
                  return (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      onClick={() => setOpenFindingId(finding.id)}
                    >
                      <TableCell>
                        <SeverityBadge severity={finding.severity} />
                      </TableCell>
                      <TableCell className="max-w-[24rem] min-w-[16rem] whitespace-normal">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenFindingId(finding.id);
                          }}
                          className="line-clamp-1 text-left text-sm font-medium hover:text-primary hover:underline focus-visible:underline focus-visible:outline-none"
                        >
                          {finding.title}
                        </button>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                          <span>{CATEGORY_LABELS[finding.category]}</span>
                          <span aria-hidden>·</span>
                          <span className="font-mono">{finding.evidence.ruleId ?? finding.id}</span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        <Link
                          href={`/app/repositories/${repositories.find((repo) => repo.fullName === finding.repository)?.id ?? "repo-forgeiq"}`}
                          onClick={(event) => event.stopPropagation()}
                          className="text-xs hover:text-primary hover:underline"
                        >
                          {finding.repository.split("/")[1]}
                        </Link>
                        <div className="text-[11px] text-muted-foreground">{finding.repository.split("/")[0]}</div>
                      </TableCell>
                      <TableCell className="hidden xl:table-cell text-xs text-muted-foreground">
                        {finding.source.label}
                      </TableCell>
                      <TableCell className="hidden max-w-[15rem] truncate font-mono text-[11px] text-muted-foreground md:table-cell">
                        {locationLabel(finding)}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <span className="flex items-center gap-1.5">
                          <span className="h-1.5 w-10 overflow-hidden rounded-full bg-muted">
                            <span
                              className="block h-full rounded-full bg-primary"
                              style={{ width: `${Math.round(finding.confidence * 100)}%` }}
                            />
                          </span>
                          <span className="text-[11px] tabular-nums text-muted-foreground">
                            {Math.round(finding.confidence * 100)}%
                          </span>
                        </span>
                      </TableCell>
                      <TableCell>
                        <FindingStatusBadge status={finding.status} />
                      </TableCell>
                      <TableCell className="pr-4 text-right text-xs whitespace-nowrap text-muted-foreground">
                        <TimeAgo iso={finding.firstDetectedAt} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-col items-center justify-between gap-2 border-t px-3 py-2.5 text-xs text-muted-foreground sm:flex-row">
            <div className="flex items-center gap-2">
              <span>
                Page {pageIndex + 1} of {pageCount}
              </span>
              <span aria-hidden>·</span>
              <label htmlFor="findings-page-size" className="flex items-center gap-1.5">
                Rows per page
                <Select
                  value={String(pagination.pageSize)}
                  onValueChange={(value) => setPagination({ pageIndex: 0, pageSize: Number(value) })}
                >
                  <SelectTrigger id="findings-page-size" size="sm" className="h-7 w-[68px]">
                    <SelectValue>{pagination.pageSize}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {[5, 10, 20].map((size) => (
                        <SelectItem key={size} value={String(size)}>
                          {size}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="xs" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
                Previous
              </Button>
              <Button variant="outline" size="xs" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      <Sheet open={openFinding !== null} onOpenChange={(open) => (open ? undefined : setOpenFindingId(null))}>
        <SheetContent side="right" className="scrollbar-thin w-full gap-0 overflow-y-auto p-0 sm:max-w-xl">
          {openFinding ? (
            <>
              <SheetHeader className="gap-2 border-b px-5 pt-5 pb-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <SeverityBadge severity={openFinding.severity} />
                  <FindingStatusBadge status={openFinding.status} />
                  <Badge variant="outline">{CATEGORY_LABELS[openFinding.category]}</Badge>
                  <span className="text-[11px] text-muted-foreground">
                    {Math.round(openFinding.confidence * 100)}% confidence
                  </span>
                </div>
                <SheetTitle className="pr-6 text-base leading-snug text-balance">{openFinding.title}</SheetTitle>
                <SheetDescription className="text-xs leading-relaxed">{openFinding.description}</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-5 py-4 text-sm">
                <Alert>
                  <WrenchIcon aria-hidden />
                  <AlertTitle>Recommended action</AlertTitle>
                  <AlertDescription>{openFinding.recommendedAction}</AlertDescription>
                </Alert>

                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Evidence</h3>
                  <dl className="grid gap-x-4 gap-y-2 rounded-lg border bg-muted/25 p-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">Rule / advisory</dt>
                      <dd className="font-mono break-all">{openFinding.evidence.ruleId ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Affected version</dt>
                      <dd className="font-mono">{openFinding.evidence.affectedVersion ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Fixed version</dt>
                      <dd className="font-mono">{openFinding.evidence.fixedVersion ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Commit</dt>
                      <dd className="font-mono">{shortSha(openFinding.commitSha)}</dd>
                    </div>
                    {openFinding.evidence.references.length > 0 ? (
                      <div className="sm:col-span-2">
                        <dt className="text-muted-foreground">References</dt>
                        <dd className="mt-1 flex flex-col gap-1">
                          {openFinding.evidence.references.map((reference) => (
                            <a
                              key={reference}
                              href={reference}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-start gap-1 font-mono text-[11px] break-all text-primary hover:underline"
                            >
                              <ExternalLinkIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
                              {reference}
                            </a>
                          ))}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </section>

                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Finding details</h3>
                  <dl className="grid gap-x-4 gap-y-2.5 rounded-lg border bg-muted/25 p-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">Repository</dt>
                      <dd>
                        <Link
                          href={`/app/repositories/${repositories.find((repo) => repo.fullName === openFinding.repository)?.id ?? "repo-forgeiq"}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {openFinding.repository}
                        </Link>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">File / package</dt>
                      <dd className="font-mono break-all">{locationLabel(openFinding)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Source provider</dt>
                      <dd>{openFinding.source.label}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Provider alert</dt>
                      <dd className="font-mono">{openFinding.source.alertId ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Severity · confidence</dt>
                      <dd>
                        {openFinding.severity} · {Math.round(openFinding.confidence * 100)}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Status</dt>
                      <dd>{STATUS_LABELS[openFinding.status]}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-muted-foreground">Fingerprint</dt>
                      <dd className="font-mono text-[11px] break-all">{openFinding.fingerprint}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">First detected</dt>
                      <dd className="tabular-nums">{formatDateTime(openFinding.firstDetectedAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Last observed</dt>
                      <dd className="tabular-nums">{formatDateTime(openFinding.lastSeenAt)}</dd>
                    </div>
                  </dl>
                </section>

                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Status history</h3>
                  <ol className="flex flex-col gap-0">
                    {openFinding.statusHistory.map((event, index) => (
                      <li key={`${event.status}-${event.at}-${index}`} className="relative flex gap-3 pb-3 last:pb-0">
                        {index < openFinding.statusHistory.length - 1 ? (
                          <span className="absolute top-5 left-[7px] h-[calc(100%-12px)] w-px bg-border" aria-hidden />
                        ) : null}
                        <span className="relative mt-1.5 size-3.5 shrink-0 rounded-full border-2 border-card bg-primary ring-1 ring-border" aria-hidden />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <FindingStatusBadge status={event.status} />
                            <span className="text-[11px] text-muted-foreground">{event.actor}</span>
                            <TimeAgo iso={event.at} className="ml-auto text-[11px] text-muted-foreground" />
                          </div>
                          <p className="text-xs leading-relaxed text-muted-foreground">{event.note}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>

                <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                  {remediationByFingerprint[openFinding.fingerprint] ? (
                    <Button size="sm" asChild>
                      <Link href={`/app/remediation/${remediationByFingerprint[openFinding.fingerprint]}`}>
                        <WrenchIcon data-icon="inline-start" aria-hidden />
                        Open remediation job
                      </Link>
                    </Button>
                  ) : null}
                  {openFinding.source.externalUrl ? (
                    <Button size="sm" variant="outline" asChild>
                      <a href={openFinding.source.externalUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLinkIcon data-icon="inline-start" aria-hidden />
                        Open in source provider
                      </a>
                    </Button>
                  ) : null}
                  {!remediationByFingerprint[openFinding.fingerprint] && openFinding.category !== "secret" && openFinding.category !== "malware" ? (
                    <Button size="sm" variant="outline" asChild>
                      <Link href="/app/remediation">
                        <WrenchIcon data-icon="inline-start" aria-hidden />
                        Review fix queue
                      </Link>
                    </Button>
                  ) : null}
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Demo drawer is read-only: status changes, dismissals, and remediation creation require the ForgeIQ
                  findings store and worker queue.
                </p>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
