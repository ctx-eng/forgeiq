"use client";

import * as React from "react";
import { SearchIcon, SearchXIcon, XIcon } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { severityTone } from "@/components/shared/badges";
import type { FindingResolution, PRFileDiff, ReviewFinding, Severity } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

const SEVERITY_WEIGHT: Record<Severity, number> = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };

const STATUS_BADGE: Record<PRFileDiff["status"], { letter: string; className: string; label: string }> = {
  added: { letter: "A", className: "text-success border-success/30 bg-success/10", label: "Added" },
  modified: { letter: "M", className: "text-info border-info/30 bg-info/10", label: "Modified" },
  deleted: { letter: "D", className: "text-critical border-critical/30 bg-critical/10", label: "Deleted" },
  renamed: { letter: "R", className: "text-warning border-warning/30 bg-warning/10", label: "Renamed" },
};

export function FileTree({
  files,
  findings,
  resolutionById,
  selectedPath,
  onSelect,
}: {
  files: PRFileDiff[];
  findings: ReviewFinding[];
  resolutionById: Record<string, FindingResolution>;
  selectedPath: string;
  onSelect: (path: string) => void;
}) {
  const [query, setQuery] = React.useState("");

  const items = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return files
      .filter((file) => !needle || file.path.toLowerCase().includes(needle))
      .map((file) => {
        const fileFindings = findings.filter((finding) => finding.path === file.path);
        const openFindings = fileFindings.filter((finding) => (resolutionById[finding.id] ?? "open") === "open");
        const worst = openFindings.reduce<Severity | null>((current, finding) => {
          if (!current || SEVERITY_WEIGHT[finding.severity] > SEVERITY_WEIGHT[current]) return finding.severity;
          return current;
        }, null);
        return { file, count: fileFindings.length, openCount: openFindings.length, worst };
      });
  }, [files, findings, query, resolutionById]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Changed files</h2>
        <span className="text-[11px] text-muted-foreground tabular-nums">{files.length}</span>
      </div>
      <div className="px-2 pb-2">
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Filter files…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Filter changed files"
            className="text-xs"
          />
          {query ? (
            <InputGroupAddon align="inline-end">
              <button
                type="button"
                onClick={() => setQuery("")}
                className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                aria-label="Clear file filter"
              >
                <XIcon className="size-3.5" aria-hidden />
              </button>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
      </div>
      <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {items.length === 0 ? (
          <li className="flex flex-col items-center gap-1.5 px-2 py-6 text-center text-xs text-muted-foreground">
            <SearchXIcon className="size-4" aria-hidden />
            No files match “{query}”.
          </li>
        ) : (
          items.map(({ file, count, openCount, worst }) => {
            const parts = file.path.split("/");
            const basename = parts.pop() ?? file.path;
            const directory = parts.length > 0 ? `${parts.join("/")}/` : "";
            const active = file.path === selectedPath;
            const badge = STATUS_BADGE[file.status];
            return (
              <li key={file.path}>
                <button
                  type="button"
                  onClick={() => onSelect(file.path)}
                  aria-current={active ? "true" : undefined}
                  aria-label={`${file.path} · ${badge.label} · ${file.additions} additions, ${file.deletions} deletions${count > 0 ? `, ${count} finding${count === 1 ? "" : "s"}` : ""}`}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "bg-accent text-accent-foreground" : "hover:bg-muted/60"
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded border text-[9px] leading-none font-semibold",
                      badge.className
                    )}
                    aria-hidden
                  >
                    {badge.letter}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-xs font-medium", active && "text-foreground")}>{basename}</span>
                    <span className="block truncate text-[10px] text-muted-foreground">{directory || "./"}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="text-[10px] tabular-nums">
                      <span className="text-success">+{file.additions}</span>{" "}
                      <span className="text-critical">−{file.deletions}</span>
                    </span>
                    {worst && openCount > 0 ? (
                      <span className={cn("tone inline-flex h-4 min-w-4 items-center justify-center rounded-full border px-1 text-[9px] font-semibold", `tone-${severityTone(worst)}`)}>
                        {openCount}
                      </span>
                    ) : count > 0 ? (
                      <span className="text-[10px] text-muted-foreground">resolved</span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
