"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  GitPullRequestIcon,
  SearchIcon,
  SearchXIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react";
import type { PaginationState, RowSelectionState, SortingState } from "@tanstack/react-table";
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from "@tanstack/react-table/legacy";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CIStatusDot, ReviewStatusBadge, RiskBadge } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { avatarToneClass } from "@/lib/format";
import type { AIReviewStatus, PRState, PullRequest, RiskLevel } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

const RISK_RANK: Record<RiskLevel, number> = { critical: 4, high: 3, medium: 2, low: 1 };
const REVIEW_RANK: Record<AIReviewStatus, number> = { running: 5, queued: 4, failed: 3, completed: 2, skipped: 1 };

interface InboxRepository {
  id: string;
  name: string;
  fullName: string;
}

const COLUMNS: { id: string; label: string; sortable?: boolean; className?: string }[] = [
  { id: "pr", label: "PR", sortable: true },
  { id: "repository", label: "Repository", sortable: true, className: "hidden md:table-cell" },
  { id: "author", label: "Author", sortable: true, className: "hidden lg:table-cell" },
  { id: "changes", label: "Changes", sortable: true, className: "hidden sm:table-cell" },
  { id: "risk", label: "Risk", sortable: true },
  { id: "review", label: "Review", sortable: true },
  { id: "updated", label: "Updated", sortable: true, className: "text-right" },
];

const DEFAULT_SORT: SortingState = [{ id: "updated", desc: true }];

export function PrInbox({
  pullRequests,
  repositories,
}: {
  pullRequests: PullRequest[];
  repositories: InboxRepository[];
}) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [repositoryFilter, setRepositoryFilter] = React.useState("all");
  const [stateFilter, setStateFilter] = React.useState("all");
  const [reviewFilter, setReviewFilter] = React.useState("all");
  const [riskFilter, setRiskFilter] = React.useState("all");
  const [sorting, setSorting] = React.useState<SortingState>(DEFAULT_SORT);
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const [pagination, setPagination] = React.useState<PaginationState>({ pageIndex: 0, pageSize: 8 });

  const filteredData = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return pullRequests.filter((pr) => {
      if (repositoryFilter !== "all" && pr.repositoryId !== repositoryFilter) return false;
      if (stateFilter !== "all" && pr.state !== stateFilter) return false;
      if (reviewFilter !== "all" && pr.reviewStatus !== reviewFilter) return false;
      if (riskFilter !== "all" && pr.risk !== riskFilter) return false;
      if (!needle) return true;
      return `${pr.title} #${pr.number} ${pr.author.name} ${pr.author.login} ${pr.repositoryFullName} ${pr.headBranch}`
        .toLowerCase()
        .includes(needle);
    });
  }, [pullRequests, repositoryFilter, reviewFilter, riskFilter, search, stateFilter]);

  const repositoryLabel =
    repositoryFilter === "all"
      ? "All repositories"
      : (repositories.find((repo) => repo.id === repositoryFilter)?.name ?? "All repositories");
  const stateLabel = { all: "All statuses", open: "Open", draft: "Draft", merged: "Merged", closed: "Closed" }[stateFilter] ?? "All statuses";
  const reviewLabel =
    {
      all: "All review states",
      completed: "Completed",
      running: "Reviewing",
      queued: "Queued",
      skipped: "Skipped",
      failed: "Failed",
    }[reviewFilter] ?? "All review states";
  const riskLabel =
    { all: "All risk", critical: "Critical", high: "High", medium: "Medium", low: "Low" }[riskFilter] ?? "All risk";

  const hasActiveFilters =
    search.trim().length > 0 ||
    repositoryFilter !== "all" ||
    stateFilter !== "all" ||
    reviewFilter !== "all" ||
    riskFilter !== "all";

  const resetPage = React.useCallback(() => setPagination((prev) => ({ ...prev, pageIndex: 0 })), []);

  React.useEffect(() => {
    resetPage();
  }, [repositoryFilter, reviewFilter, riskFilter, search, stateFilter, resetPage]);

  const clearFilters = () => {
    setSearch("");
    setRepositoryFilter("all");
    setStateFilter("all");
    setReviewFilter("all");
    setRiskFilter("all");
    setSorting(DEFAULT_SORT);
    setRowSelection({});
  };

  const columns = React.useMemo<LegacyColumnDef<PullRequest>[]>(
    () => [
      { id: "pr", accessorFn: (row) => row.number, header: "PR" },
      { id: "repository", accessorFn: (row) => row.repositoryFullName, header: "Repository" },
      { id: "author", accessorFn: (row) => row.author.name, header: "Author" },
      { id: "changes", accessorFn: (row) => row.additions + row.deletions, header: "Changes" },
      { id: "risk", accessorFn: (row) => RISK_RANK[row.risk], header: "Risk", sortDescFirst: true },
      { id: "review", accessorFn: (row) => REVIEW_RANK[row.reviewStatus], header: "Review" },
      { id: "updated", accessorFn: (row) => row.lastActivityAt, header: "Updated" },
    ],
    []
  );

  const table = useLegacyTable({
    data: filteredData,
    columns,
    state: { sorting, rowSelection, pagination },
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onPaginationChange: setPagination,
    getRowId: (row) => row.id,
    enableRowSelection: true,
    autoResetPageIndex: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const rows = table.getRowModel().rows;
  const selectedRows = table.getSelectedRowModel().rows;
  const selectedCount = selectedRows.length;
  const pageCount = Math.max(1, table.getPageCount());
  const pageIndex = table.getState().pagination.pageIndex;
  const total = filteredData.length;
  const rangeStart = total === 0 ? 0 : pageIndex * pagination.pageSize + 1;
  const rangeEnd = Math.min(total, (pageIndex + 1) * pagination.pageSize);

  const queueReviews = () => {
    const numbers = selectedRows.map((row) => `#${row.original.number}`).join(", ");
    toast.info(`${selectedCount} pull ${selectedCount === 1 ? "request" : "requests"} selected`, {
      description: `Demo mode: ${numbers} would be queued for AI review. No backend queue is connected.`,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <InputGroup className="lg:max-w-sm">
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search title, author, repository, or #number…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search pull requests"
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
            <Select value={repositoryFilter} onValueChange={setRepositoryFilter}>
              <SelectTrigger size="sm" className="w-[150px]" aria-label="Filter by repository">
                <SelectValue>{repositoryLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All repositories</SelectItem>
                  {repositories.map((repo) => (
                    <SelectItem key={repo.id} value={repo.id}>
                      {repo.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger size="sm" className="w-[125px]" aria-label="Filter by status">
                <SelectValue>{stateLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="merged">Merged</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select value={reviewFilter} onValueChange={setReviewFilter}>
              <SelectTrigger size="sm" className="w-[145px]" aria-label="Filter by review status">
                <SelectValue>{reviewLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All review states</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="running">Reviewing</SelectItem>
                  <SelectItem value="queued">Queued</SelectItem>
                  <SelectItem value="skipped">Skipped</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select value={riskFilter} onValueChange={setRiskFilter}>
              <SelectTrigger size="sm" className="w-[120px]" aria-label="Filter by risk level">
                <SelectValue>{riskLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All risk</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <XIcon data-icon="inline-start" aria-hidden />
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span aria-live="polite">
            Showing {rangeStart}–{rangeEnd} of {total} pull {total === 1 ? "request" : "requests"}
            {hasActiveFilters ? ` (filtered from ${pullRequests.length})` : ""}
          </span>
          {selectedCount > 0 ? (
            <div className="flex items-center gap-2">
              <span className="font-medium text-foreground">{selectedCount} selected</span>
              <Button size="xs" variant="outline" onClick={queueReviews}>
                <SparklesIcon data-icon="inline-start" aria-hidden />
                Queue AI review
              </Button>
              <Button size="xs" variant="ghost" onClick={() => table.resetRowSelection()}>
                Clear selection
              </Button>
            </div>
          ) : (
            <span className="hidden sm:inline">Click a row to open the review workspace</span>
          )}
        </div>
      </div>

      {filteredData.length === 0 ? (
        <Empty className="rounded-xl border py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No pull requests match these filters</EmptyTitle>
            <EmptyDescription>
              Try a different repository, status, or search term. {pullRequests.length} pull requests exist in the demo
              snapshot.
            </EmptyDescription>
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
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-9">
                    <Checkbox
                      aria-label="Select all pull requests on this page"
                      checked={
                        table.getIsAllPageRowsSelected()
                          ? true
                          : table.getIsSomePageRowsSelected()
                            ? "indeterminate"
                            : false
                      }
                      onCheckedChange={(checked) => table.toggleAllPageRowsSelected(checked === true)}
                    />
                  </TableHead>
                  {COLUMNS.map((column) => {
                    const tableColumn = table.getColumn(column.id);
                    const sorted = tableColumn?.getIsSorted();
                    const ariaSort = sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined;
                    return (
                      <TableHead
                        key={column.id}
                        aria-sort={ariaSort}
                        className={cn(column.className, column.id === "updated" && "pr-4")}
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
                  const pr = row.original;
                  const selected = row.getIsSelected();
                  return (
                    <TableRow
                      key={row.id}
                      data-state={selected ? "selected" : undefined}
                      className="cursor-pointer"
                      onClick={(event) => {
                        const target = event.target as HTMLElement;
                        if (target.closest("a, button, [role=checkbox], input")) return;
                        router.push(`/app/pull-requests/${pr.id}`);
                      }}
                    >
                      <TableCell>
                        <Checkbox
                          aria-label={`Select pull request #${pr.number}`}
                          checked={selected}
                          onCheckedChange={(checked) => row.toggleSelected(checked === true)}
                        />
                      </TableCell>
                      <TableCell className="max-w-[24rem] min-w-[16rem] whitespace-normal">
                        <div className="flex flex-col gap-1">
                          <Link
                            href={`/app/pull-requests/${pr.id}`}
                            className="line-clamp-1 text-sm font-medium hover:text-primary hover:underline"
                          >
                            {pr.title}
                          </Link>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span className="font-mono">#{pr.number}</span>
                            <span aria-hidden>·</span>
                            <span className="max-w-[10rem] truncate font-mono" title={`${pr.headBranch} → ${pr.baseBranch}`}>
                              {pr.headBranch}
                            </span>
                            <span aria-hidden>→</span>
                            <span className="font-mono">{pr.baseBranch}</span>
                            <span aria-hidden>·</span>
                            <span className="font-mono">{pr.headSha.slice(0, 7)}</span>
                            <CIStatusDot status={pr.ciStatus} className="ml-0.5" />
                          </div>
                          {pr.labels.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {pr.labels.slice(0, 3).map((label) => (
                                <span
                                  key={label}
                                  className="rounded-full border bg-muted/60 px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground"
                                >
                                  {label}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <div className="flex flex-col">
                          <Link
                            href={`/app/repositories/${pr.repositoryId}`}
                            className="text-xs font-medium hover:text-primary hover:underline"
                          >
                            {pr.repositoryFullName.split("/")[1]}
                          </Link>
                          <span className="text-[11px] text-muted-foreground">{pr.repositoryFullName.split("/")[0]}</span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        <span className="flex items-center gap-2">
                          <Avatar className="size-6">
                            <AvatarFallback className={cn("text-[10px] font-semibold ring-1", avatarToneClass(pr.author.avatarTone))}>
                              {pr.author.initials}
                            </AvatarFallback>
                          </Avatar>
                          <span className="text-xs">{pr.author.name}</span>
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <div className="flex flex-col text-xs tabular-nums">
                          <span>
                            <span className="text-success">+{pr.additions}</span>{" "}
                            <span className="text-critical">−{pr.deletions}</span>
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {pr.changedFiles} file{pr.changedFiles === 1 ? "" : "s"} · {pr.commits} commit{pr.commits === 1 ? "" : "s"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <RiskBadge level={pr.risk} />
                          <span className="text-[11px] text-muted-foreground tabular-nums">score {pr.riskScore}/100</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <ReviewStatusBadge status={pr.reviewStatus} />
                          {pr.state === "merged" ? (
                            <span className="text-[11px] text-muted-foreground">Merged</span>
                          ) : pr.state === "draft" ? (
                            <span className="text-[11px] text-muted-foreground">Draft</span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="pr-4 text-right text-xs whitespace-nowrap text-muted-foreground">
                        <TimeAgo iso={pr.lastActivityAt} />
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
              <label htmlFor="pr-page-size" className="flex items-center gap-1.5">
                Rows per page
                <Select
                  value={String(pagination.pageSize)}
                  onValueChange={(value) =>
                    setPagination({ pageIndex: 0, pageSize: Number(value) })
                  }
                >
                  <SelectTrigger id="pr-page-size" size="sm" className="h-7 w-[68px]">
                    <SelectValue>{pagination.pageSize}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {[5, 8, 12].map((size) => (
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
              <Button
                variant="outline"
                size="xs"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
              >
                Previous
              </Button>
              <Button variant="outline" size="xs" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <GitPullRequestIcon className="size-3.5" aria-hidden />
        <span>
          {pullRequests.filter((pr) => pr.state === "open" || pr.state === "draft").length} open across{" "}
          {repositories.length} repositories · click column headers to sort
        </span>
      </div>
    </div>
  );
}
