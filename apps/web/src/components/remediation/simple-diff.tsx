import { CodeText } from "@/components/pull-requests/workspace/code-tokens";
import type { DiffLine } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

export function SimpleDiff({ path, lines }: { path: string; lines: DiffLine[] }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5">
        <span className="truncate font-mono text-[11px] font-medium" title={path}>
          {path}
        </span>
        <span className="text-[10px] text-muted-foreground">a/{path.split("/").pop()} → b/{path.split("/").pop()}</span>
      </div>
      <div className="scrollbar-thin overflow-x-auto font-mono text-[11.5px] leading-5">
        {lines.map((line, index) =>
          line.kind === "hunk" ? (
            <div
              key={`${index}-hunk`}
              className="border-y border-border/60 bg-muted/50 px-3 py-0.5 text-[11px] whitespace-pre text-muted-foreground"
            >
              {line.content}
            </div>
          ) : (
            <div
              key={`${index}-${line.kind}-${line.newLine ?? "x"}-${line.oldLine ?? "x"}`}
              className={cn(
                "flex min-w-0 items-start pr-3",
                line.kind === "add" && "bg-success/10",
                line.kind === "del" && "bg-critical/10"
              )}
            >
              <span className="w-9 shrink-0 pr-1.5 text-right text-[11px] text-muted-foreground/70 select-none tabular-nums">
                {line.oldLine ?? ""}
              </span>
              <span className="w-9 shrink-0 pr-1.5 text-right text-[11px] text-muted-foreground/70 select-none tabular-nums">
                {line.newLine ?? ""}
              </span>
              <span
                className={cn(
                  "w-4 shrink-0 text-center select-none",
                  line.kind === "add" && "text-success",
                  line.kind === "del" && "text-critical"
                )}
                aria-hidden
              >
                {line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}
              </span>
              <code className="min-w-0 flex-1 whitespace-pre text-foreground">
                <CodeText content={line.content} />
              </code>
            </div>
          )
        )}
      </div>
    </div>
  );
}
