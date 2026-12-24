"use client";

import * as React from "react";
import { Columns2Icon, Rows3Icon } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SeverityBadge, severityTone } from "@/components/shared/badges";
import type { DiffLine, FindingResolution, PRFileDiff, ReviewFinding } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";
import { CodeText } from "./code-tokens";

type ViewMode = "unified" | "split";

interface DiffViewerProps {
  file: PRFileDiff | null;
  findings: ReviewFinding[];
  resolutionById: Record<string, FindingResolution>;
  selectedFindingId: string | null;
  onSelectFinding: (findingId: string) => void;
  view: ViewMode;
  onViewChange: (view: ViewMode) => void;
  scrollRequest: number;
}

const STATUS_LABEL: Record<PRFileDiff["status"], string> = {
  added: "Added",
  modified: "Modified",
  deleted: "Deleted",
  renamed: "Renamed",
};

function findingsForNewLine(findings: ReviewFinding[], newLine: number | null): ReviewFinding[] {
  if (newLine === null) return [];
  return findings.filter((finding) => newLine >= finding.startLine && newLine <= finding.endLine);
}

function FindingMarker({
  finding,
  resolution,
  selected,
  onSelect,
}: {
  finding: ReviewFinding;
  resolution: FindingResolution;
  selected: boolean;
  onSelect: () => void;
}) {
  const tone = severityTone(finding.severity);
  return (
    <button
      type="button"
      data-marker-finding={finding.id}
      onClick={onSelect}
      aria-label={`Finding: ${finding.title} (${finding.severity})`}
      aria-pressed={selected}
      title={`${finding.title} · ${finding.severity}${resolution !== "open" ? ` · ${resolution}` : ""}`}
      className={cn(
        "tone inline-flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px] leading-none font-bold transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        `tone-${tone}`,
        resolution !== "open" && "opacity-40",
        selected && "ring-2 ring-primary ring-offset-1 ring-offset-background"
      )}
    >
      {finding.severity.charAt(0).toUpperCase()}
    </button>
  );
}

function LineNumber({ value }: { value: number | null }) {
  return (
    <span className="w-9 shrink-0 pr-1.5 text-right text-[11px] text-muted-foreground/70 select-none tabular-nums">
      {value ?? ""}
    </span>
  );
}

function UnifiedRow({
  line,
  findings,
  resolutionById,
  selectedFindingId,
  onSelectFinding,
}: {
  line: DiffLine;
  findings: ReviewFinding[];
  resolutionById: Record<string, FindingResolution>;
  selectedFindingId: string | null;
  onSelectFinding: (id: string) => void;
}) {
  if (line.kind === "hunk") {
    return (
      <div className="border-y border-border/60 bg-muted/60 px-3 py-1 text-[11px] whitespace-pre text-muted-foreground">
        {line.content}
      </div>
    );
  }

  const lineFindings = findingsForNewLine(findings, line.newLine);
  const activeFinding = lineFindings.find((finding) => finding.id === selectedFindingId) ?? null;
  const markerFinding = activeFinding ?? lineFindings[0] ?? null;
  const markerResolution = markerFinding ? (resolutionById[markerFinding.id] ?? "open") : "open";

  return (
    <div
      className={cn(
        "flex min-w-0 items-start pr-3",
        line.kind === "add" && "bg-success/10",
        line.kind === "del" && "bg-critical/10",
        line.kind === "context" && "hover:bg-muted/30",
        activeFinding && "outline outline-1 -outline-offset-1 outline-primary/60"
      )}
    >
      <LineNumber value={line.oldLine} />
      <LineNumber value={line.newLine} />
      <span className="flex w-6 shrink-0 items-center justify-center pt-0.5">
        {markerFinding ? (
          <FindingMarker
            finding={markerFinding}
            resolution={markerResolution}
            selected={activeFinding !== null}
            onSelect={() => onSelectFinding(markerFinding.id)}
          />
        ) : null}
      </span>
      <span
        className={cn(
          "w-4 shrink-0 text-center text-[12px] leading-5 select-none",
          line.kind === "add" && "text-success",
          line.kind === "del" && "text-critical",
          line.kind === "context" && "text-transparent"
        )}
        aria-hidden
      >
        {line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}
      </span>
      <code className="min-w-0 flex-1 py-0 text-[12px] leading-5 whitespace-pre text-foreground">
        <CodeText content={line.content} />
      </code>
    </div>
  );
}

function SplitCell({
  line,
  side,
  findings,
  resolutionById,
  selectedFindingId,
  onSelectFinding,
}: {
  line: DiffLine | null;
  side: "left" | "right";
  findings: ReviewFinding[];
  resolutionById: Record<string, FindingResolution>;
  selectedFindingId: string | null;
  onSelectFinding: (id: string) => void;
}) {
  if (!line) {
    return <div className="flex min-h-5 border-l border-border/40 bg-muted/30" aria-hidden />;
  }
  const lineFindings = side === "right" ? findingsForNewLine(findings, line.newLine) : [];
  const activeFinding = lineFindings.find((finding) => finding.id === selectedFindingId) ?? null;
  const markerFinding = activeFinding ?? lineFindings[0] ?? null;
  const markerResolution = markerFinding ? (resolutionById[markerFinding.id] ?? "open") : "open";

  return (
    <div
      className={cn(
        "scrollbar-thin flex min-w-0 items-start overflow-x-auto border-l border-border/40 pr-2",
        line.kind === "add" && "bg-success/10",
        line.kind === "del" && "bg-critical/10",
        activeFinding && "outline outline-1 -outline-offset-1 outline-primary/60"
      )}
    >
      <LineNumber value={side === "left" ? line.oldLine : line.newLine} />
      <span className="flex w-5 shrink-0 items-center justify-center pt-0.5">
        {markerFinding ? (
          <FindingMarker
            finding={markerFinding}
            resolution={markerResolution}
            selected={activeFinding !== null}
            onSelect={() => onSelectFinding(markerFinding.id)}
          />
        ) : null}
      </span>
      <code className="min-w-0 flex-1 py-0 text-[12px] leading-5 whitespace-pre text-foreground">
        <CodeText content={line.content} />
      </code>
    </div>
  );
}

type SplitRow =
  | { kind: "hunk"; content: string }
  | { kind: "pair"; left: DiffLine | null; right: DiffLine | null };

function buildSplitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line) break;
    if (line.kind === "hunk") {
      rows.push({ kind: "hunk", content: line.content });
      index += 1;
      continue;
    }
    if (line.kind === "context") {
      rows.push({ kind: "pair", left: line, right: line });
      index += 1;
      continue;
    }
    const deletions: DiffLine[] = [];
    const additions: DiffLine[] = [];
    while (index < lines.length) {
      const current = lines[index];
      if (!current || (current.kind !== "del" && current.kind !== "add")) break;
      if (current.kind === "del") deletions.push(current);
      else additions.push(current);
      index += 1;
    }
    const count = Math.max(deletions.length, additions.length);
    for (let rowIndex = 0; rowIndex < count; rowIndex += 1) {
      rows.push({ kind: "pair", left: deletions[rowIndex] ?? null, right: additions[rowIndex] ?? null });
    }
  }
  return rows;
}

export function DiffViewer({
  file,
  findings,
  resolutionById,
  selectedFindingId,
  onSelectFinding,
  view,
  onViewChange,
  scrollRequest,
}: DiffViewerProps) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const fileFindings = React.useMemo(
    () => (file ? findings.filter((finding) => finding.path === file.path) : []),
    [file, findings]
  );

  React.useEffect(() => {
    if (!selectedFindingId || !file) return;
    const container = scrollRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`[data-marker-finding="${selectedFindingId}"]`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [selectedFindingId, scrollRequest, file, view]);

  if (!file) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
        Select a changed file to inspect its diff.
      </div>
    );
  }

  const splitRows = view === "split" ? buildSplitRows(file.lines) : [];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex flex-col gap-1.5 border-b bg-muted/25 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 truncate font-mono text-xs font-medium" title={file.path}>
            {file.path}
          </span>
          <span className="rounded border bg-background px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
            {STATUS_LABEL[file.status]}
          </span>
          <span className="text-[11px] tabular-nums">
            <span className="text-success">+{file.additions}</span>{" "}
            <span className="text-critical">−{file.deletions}</span>
          </span>
          {fileFindings.length > 0 ? (
            <span className="flex items-center gap-1">
              <SeverityBadge severity={fileFindings[0]?.severity ?? "info"} />
              <span className="text-[11px] text-muted-foreground">
                {fileFindings.length} finding{fileFindings.length === 1 ? "" : "s"}
              </span>
            </span>
          ) : (
            <span className="text-[11px] text-muted-foreground">no findings</span>
          )}
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(value) => {
              if (value === "unified" || value === "split") onViewChange(value);
            }}
            variant="outline"
            size="sm"
            aria-label="Diff layout"
            className="ml-auto"
          >
            <ToggleGroupItem value="unified" aria-label="Unified diff view" className="gap-1 text-[11px]">
              <Rows3Icon className="size-3.5" aria-hidden />
              Unified
            </ToggleGroupItem>
            <ToggleGroupItem value="split" aria-label="Split diff view" className="gap-1 text-[11px]">
              <Columns2Icon className="size-3.5" aria-hidden />
              Split
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{file.summary}</p>
      </div>

      <div
        ref={scrollRef}
        tabIndex={0}
        role="region"
        aria-label={`Code diff for ${file.path}`}
        className="scrollbar-thin min-h-0 flex-1 overflow-auto font-mono outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {view === "unified" ? (
          <div className="min-w-[640px] py-1">
            {file.lines.map((line, index) => (
              <UnifiedRow
                key={`${index}-${line.kind}-${line.newLine ?? "x"}-${line.oldLine ?? "x"}`}
                line={line}
                findings={fileFindings}
                resolutionById={resolutionById}
                selectedFindingId={selectedFindingId}
                onSelectFinding={onSelectFinding}
              />
            ))}
          </div>
        ) : (
          <div className="min-w-[820px] py-1">
            {splitRows.map((row, index) =>
              row.kind === "hunk" ? (
                <div
                  key={`hunk-${index}`}
                  className="border-y border-border/60 bg-muted/60 px-3 py-1 text-[11px] whitespace-pre text-muted-foreground"
                >
                  {row.content}
                </div>
              ) : (
                <div key={`row-${index}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <SplitCell
                    line={row.left}
                    side="left"
                    findings={fileFindings}
                    resolutionById={resolutionById}
                    selectedFindingId={selectedFindingId}
                    onSelectFinding={onSelectFinding}
                  />
                  <SplitCell
                    line={row.right}
                    side="right"
                    findings={fileFindings}
                    resolutionById={resolutionById}
                    selectedFindingId={selectedFindingId}
                    onSelectFinding={onSelectFinding}
                  />
                </div>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export type { ViewMode };
