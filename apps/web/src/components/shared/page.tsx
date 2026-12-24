import * as React from "react";
import Link from "next/link";
import { ArrowDownRightIcon, ArrowUpRightIcon, InfoIcon, MinusIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import type { DashboardMetric } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  meta,
  eyebrow,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  meta?: React.ReactNode;
  eyebrow?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b pb-5 md:flex-row md:items-end md:justify-between">
      <div className="flex min-w-0 flex-col gap-1.5">
        {eyebrow ? <div className="text-xs font-medium tracking-wide text-primary uppercase">{eyebrow}</div> : null}
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {description ? <p className="max-w-3xl text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p> : null}
        {meta ? <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">{meta}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function DemoNotice({
  children,
  className,
  compact = false,
}: {
  children?: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-2 rounded-lg border border-dashed bg-muted/40 text-xs leading-relaxed text-muted-foreground",
        compact ? "px-2.5 py-1.5" : "px-3 py-2",
        className
      )}
    >
      <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <p>
        {children ??
          "Demo data — this view is served by the ForgeIQ demo provider from typed fixtures. No live backend or GitHub App is connected."}
      </p>
    </div>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "tone tone-medium inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[11px] leading-none font-medium",
        className
      )}
      title="Fixture data from the demo provider — no live backend is connected."
    >
      <span className="tone-dot size-1.5 rounded-full" />
      Demo data
    </span>
  );
}

export function MetricCard({
  metric,
  icon,
}: {
  metric: DashboardMetric;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={metric.href}
      className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`${metric.label}: ${metric.value}`}
    >
      <Card className="h-full gap-2.5 py-4 transition-shadow group-hover:ring-primary/30">
        <CardHeader className="flex items-start justify-between gap-3">
          <CardDescription className="text-xs font-medium text-muted-foreground">{metric.label}</CardDescription>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground ring-1 ring-border transition-colors group-hover:bg-accent group-hover:text-accent-foreground [&_svg]:size-4">
            {icon}
          </span>
        </CardHeader>
        <CardContent className="flex flex-col gap-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{metric.value}</span>
            {metric.trend ? (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 text-xs font-medium",
                  metric.trend.direction === "flat"
                    ? "text-muted-foreground"
                    : metric.trend.good
                      ? "text-success"
                      : "text-critical"
                )}
              >
                {metric.trend.direction === "up" ? (
                  <ArrowUpRightIcon className="size-3" aria-hidden />
                ) : metric.trend.direction === "down" ? (
                  <ArrowDownRightIcon className="size-3" aria-hidden />
                ) : (
                  <MinusIcon className="size-3" aria-hidden />
                )}
                {metric.trend.label}
              </span>
            ) : null}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{metric.hint}</p>
        </CardContent>
      </Card>
    </Link>
  );
}

export function SectionHeading({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function DemoValue({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span className="text-muted-foreground" title={title ?? "Pricing is not configured in AI provider settings."}>
      {children}
    </span>
  );
}
