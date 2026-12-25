import * as React from "react";
import { AlertTriangleIcon, DatabaseIcon, InfoIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type DataSource = "live" | "demo" | "unavailable";

const SOURCE_STYLES: Record<DataSource, { className: string; label: string; title: string }> = {
  live: {
    className: "tone tone-success",
    label: "Live data",
    title: "Read from the connected ForgeIQ PostgreSQL stores.",
  },
  demo: {
    className: "tone tone-medium",
    label: "Demo data",
    title: "Fixture data from the demo provider — no live backend is connected.",
  },
  unavailable: {
    className: "tone tone-critical",
    label: "Unavailable",
    title: "The backing data source is not configured or not reachable.",
  },
};

export function DataSourceBadge({ source, detail, className }: { source: DataSource; detail?: string; className?: string }) {
  const style = SOURCE_STYLES[source];
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} title={detail ?? style.title}>
      <span className={cn("inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[11px] leading-none font-medium", style.className)}>
        <span className="tone-dot size-1.5 rounded-full" />
        {style.label}
      </span>
      {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
    </span>
  );
}

export function UnavailablePanel({
  title,
  description,
  steps,
}: {
  title: string;
  description: React.ReactNode;
  steps?: React.ReactNode[];
}) {
  return (
    <section
      role="status"
      className="flex flex-col gap-3 rounded-xl border border-dashed bg-muted/30 px-5 py-6"
      aria-label={title}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground ring-1 ring-border">
          <DatabaseIcon className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
          <p className="max-w-2xl text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p>
        </div>
      </div>
      {steps && steps.length > 0 ? (
        <ol className="ml-12 flex list-decimal flex-col gap-1.5 text-xs leading-relaxed text-muted-foreground">
          {steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      ) : null}
      <p className="ml-12 flex items-start gap-1.5 text-xs text-muted-foreground">
        <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        No values are shown rather than fabricated counts.
      </p>
    </section>
  );
}

export function LiveNotice({ children }: { children: React.ReactNode }) {
  return (
    <div role="note" className="flex items-start gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
      <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <p>{children}</p>
    </div>
  );
}
