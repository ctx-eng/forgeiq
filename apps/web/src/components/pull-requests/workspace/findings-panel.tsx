"use client";

import * as React from "react";
import { ChevronDownIcon, ChevronUpIcon, ListFilterIcon, ShieldCheckIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type {
  FindingComment,
  FindingResolution,
  ReviewFinding,
  Severity,
  SpecialistId,
} from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";
import { FindingCard } from "./finding-card";

const SEVERITY_WEIGHT: Record<Severity, number> = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };
const SEVERITY_FILTERS: { severity: Severity; label: string }[] = [
  { severity: "critical", label: "Critical" },
  { severity: "high", label: "High" },
  { severity: "medium", label: "Medium" },
  { severity: "low", label: "Low" },
];
const SPECIALIST_FILTERS: { id: SpecialistId | "all"; label: string }[] = [
  { id: "all", label: "All specialists" },
  { id: "security", label: "Security" },
  { id: "correctness", label: "Correctness" },
  { id: "reliability", label: "Reliability" },
  { id: "performance", label: "Performance" },
  { id: "testing", label: "Testing" },
];

export function FindingsPanel({
  findings,
  selectedFindingId,
  resolutionById,
  commentsById,
  prHtmlUrl,
  onSelect,
  onResolve,
  onReopen,
  onDismiss,
  onAddComment,
}: {
  findings: ReviewFinding[];
  selectedFindingId: string | null;
  resolutionById: Record<string, FindingResolution>;
  commentsById: Record<string, FindingComment[]>;
  prHtmlUrl: string;
  onSelect: (findingId: string) => void;
  onResolve: (findingId: string) => void;
  onReopen: (findingId: string) => void;
  onDismiss: (findingId: string, reason: string, note: string) => void;
  onAddComment: (findingId: string, body: string) => void;
}) {
  const [severityFilters, setSeverityFilters] = React.useState<Severity[]>([]);
  const [specialistFilter, setSpecialistFilter] = React.useState<SpecialistId | "all">("all");
  const [expandedId, setExpandedId] = React.useState<string | null>(selectedFindingId);

  const filtered = React.useMemo(() => {
    return findings
      .filter((finding) => {
        if (severityFilters.length > 0 && !severityFilters.includes(finding.severity)) return false;
        if (specialistFilter !== "all" && finding.specialist !== specialistFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const severityDiff = SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity];
        if (severityDiff !== 0) return severityDiff;
        if (a.path !== b.path) return a.path.localeCompare(b.path);
        return a.startLine - b.startLine;
      });
  }, [findings, severityFilters, specialistFilter]);

  React.useEffect(() => {
    if (!selectedFindingId) return;
    setExpandedId(selectedFindingId);
    const visible = findings
      .filter((finding) => {
        if (severityFilters.length > 0 && !severityFilters.includes(finding.severity)) return false;
        if (specialistFilter !== "all" && finding.specialist !== specialistFilter) return false;
        return true;
      })
      .some((finding) => finding.id === selectedFindingId);
    if (!visible) {
      setSeverityFilters([]);
      setSpecialistFilter("all");
    }
    // Only react to external selection changes (diff markers, navigation).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFindingId]);

  const filtersActive = severityFilters.length > 0 || specialistFilter !== "all";

  const clearFilters = () => {
    setSeverityFilters([]);
    setSpecialistFilter("all");
  };

  const toggleSeverity = (severity: Severity) => {
    setSeverityFilters((prev) => (prev.includes(severity) ? prev.filter((item) => item !== severity) : [...prev, severity]));
  };

  const scrollToCard = (findingId: string) => {
    window.requestAnimationFrame(() => {
      document.getElementById(`finding-${findingId}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const navigate = (direction: "prev" | "next") => {
    if (filtered.length === 0) return;
    const currentIndex = filtered.findIndex((finding) => finding.id === selectedFindingId);
    let nextIndex: number;
    if (currentIndex === -1) {
      nextIndex = direction === "next" ? 0 : filtered.length - 1;
    } else {
      nextIndex = direction === "next" ? (currentIndex + 1) % filtered.length : (currentIndex - 1 + filtered.length) % filtered.length;
    }
    const next = filtered[nextIndex];
    if (!next) return;
    setExpandedId(next.id);
    onSelect(next.id);
    scrollToCard(next.id);
  };

  const specialistLabel = SPECIALIST_FILTERS.find((entry) => entry.id === specialistFilter)?.label ?? "All specialists";
  const openCount = findings.filter((finding) => (resolutionById[finding.id] ?? "open") === "open").length;

  if (findings.length === 0) {
    return (
      <Empty className="py-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ShieldCheckIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No findings for this pull request</EmptyTitle>
          <EmptyDescription>
            The deterministic rules and review specialists did not report anything for the changed lines.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Findings · {filtered.length}
            {filtersActive ? ` of ${findings.length}` : ""}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {openCount} open · {findings.length - openCount} resolved or dismissed in session
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-xs" onClick={() => navigate("prev")} disabled={filtered.length === 0} aria-label="Previous finding">
            <ChevronUpIcon aria-hidden />
          </Button>
          <Button variant="outline" size="icon-xs" onClick={() => navigate("next")} disabled={filtered.length === 0} aria-label="Next finding">
            <ChevronDownIcon aria-hidden />
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border bg-muted/25 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
            <ListFilterIcon className="size-3" aria-hidden />
            Severity
          </span>
          {SEVERITY_FILTERS.map((entry) => {
            const count = findings.filter((finding) => finding.severity === entry.severity).length;
            const active = severityFilters.includes(entry.severity);
            return (
              <button
                key={entry.severity}
                type="button"
                aria-pressed={active}
                onClick={() => toggleSeverity(entry.severity)}
                className={cn(
                  "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary/40 bg-primary/12 text-primary"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {entry.label}
                <span className="tabular-nums opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <Select value={specialistFilter} onValueChange={(value) => setSpecialistFilter(value as SpecialistId | "all")}>
            <SelectTrigger size="sm" className="h-7 flex-1 text-xs" aria-label="Filter findings by specialist">
              <SelectValue>{specialistLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {SPECIALIST_FILTERS.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {filtersActive ? (
            <Button variant="ghost" size="xs" onClick={clearFilters}>
              <XIcon data-icon="inline-start" aria-hidden />
              Clear
            </Button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-3 py-8 text-center">
          <p className="text-sm font-medium">No findings match these filters</p>
          <p className="text-xs text-muted-foreground">
            {findings.length} finding{findings.length === 1 ? " exists" : "s exist"} for this pull request.
          </p>
          <Button variant="outline" size="xs" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {filtered.map((finding) => (
            <FindingCard
              key={finding.id}
              finding={finding}
              resolution={resolutionById[finding.id] ?? "open"}
              selected={selectedFindingId === finding.id}
              expanded={expandedId === finding.id}
              comments={commentsById[finding.id] ?? []}
              prHtmlUrl={prHtmlUrl}
              onToggle={() => {
                if (expandedId === finding.id) {
                  setExpandedId(null);
                  return;
                }
                setExpandedId(finding.id);
                onSelect(finding.id);
              }}
              onResolve={() => onResolve(finding.id)}
              onReopen={() => onReopen(finding.id)}
              onDismiss={(reason, note) => onDismiss(finding.id, reason, note)}
              onAddComment={(body) => onAddComment(finding.id, body)}
            />
          ))}
        </ul>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Demo mode: resolving, dismissing, and commenting update this browser session only. No ForgeIQ findings store or
        audit log is written.
      </p>
    </div>
  );
}
