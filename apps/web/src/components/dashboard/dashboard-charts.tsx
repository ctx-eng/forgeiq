"use client";

import Link from "next/link";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRightIcon } from "lucide-react";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatShortDate } from "@/lib/format";
import type { DashboardData, Severity } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

const SEVERITY_CHART_COLOR: Record<Severity, string> = {
  critical: "var(--chart-4)",
  high: "var(--chart-3)",
  medium: "var(--chart-1)",
  low: "var(--chart-5)",
  info: "var(--muted-foreground)",
};

const reviewActivityConfig = {
  reviews: { label: "Reviews", color: "var(--chart-1)" },
  findings: { label: "Findings", color: "var(--chart-3)" },
} satisfies ChartConfig;

export function ReviewActivityChart({ data }: { data: DashboardData["reviewActivity"] }) {
  return (
    <ChartContainer config={reviewActivityConfig} className="aspect-auto h-56 w-full">
      <AreaChart data={data} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
        <defs>
          <linearGradient id="fill-reviews" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-reviews)" stopOpacity={0.35} />
            <stop offset="95%" stopColor="var(--color-reviews)" stopOpacity={0.04} />
          </linearGradient>
          <linearGradient id="fill-findings" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-findings)" stopOpacity={0.25} />
            <stop offset="95%" stopColor="var(--color-findings)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={28}
          tickFormatter={(value: string) => formatShortDate(value)}
        />
        <YAxis tickLine={false} axisLine={false} width={28} tickMargin={4} allowDecimals={false} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(value) => formatShortDate(String(value))}
            />
          }
        />
        <Area
          dataKey="findings"
          type="monotone"
          stroke="var(--color-findings)"
          strokeWidth={1.5}
          fill="url(#fill-findings)"
          dot={false}
          activeDot={{ r: 3 }}
          isAnimationActive={false}
        />
        <Area
          dataKey="reviews"
          type="monotone"
          stroke="var(--color-reviews)"
          strokeWidth={2}
          fill="url(#fill-reviews)"
          dot={false}
          activeDot={{ r: 3 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}

const findingsSeverityConfig = {
  count: { label: "Open findings" },
} satisfies ChartConfig;

export function FindingsBySeverityChart({ data }: { data: DashboardData["findingsBySeverity"] }) {
  const rows = data.map((entry) => ({
    ...entry,
    label: entry.severity.charAt(0).toUpperCase() + entry.severity.slice(1),
    fill: SEVERITY_CHART_COLOR[entry.severity],
  }));

  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">No open findings.</p>;
  }

  return (
    <ChartContainer config={findingsSeverityConfig} className="aspect-auto h-56 w-full">
      <BarChart data={rows} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 4 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" dataKey="count" tickLine={false} axisLine={false} allowDecimals={false} tickMargin={4} />
        <YAxis
          type="category"
          dataKey="label"
          tickLine={false}
          axisLine={false}
          width={64}
          tickMargin={4}
        />
        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
        <Bar dataKey="count" radius={4} barSize={18} isAnimationActive={false}>
          {rows.map((row) => (
            <Cell key={row.severity} fill={row.fill} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

export function FindingsByCategoryList({ data }: { data: DashboardData["findingsByCategory"] }) {
  const max = Math.max(1, ...data.map((entry) => entry.count));
  if (data.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No open findings.</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {data.map((entry) => (
        <li key={entry.category} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-foreground">{entry.category}</span>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">{entry.count}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary/80" style={{ width: `${Math.max(6, (entry.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const remediationConfig = {
  validated: { label: "Validated", color: "var(--chart-1)" },
  published: { label: "Published", color: "var(--chart-2)" },
} satisfies ChartConfig;

export function RemediationTrendChart({ data }: { data: DashboardData["remediationTrend"] }) {
  return (
    <ChartContainer config={remediationConfig} className="aspect-auto h-56 w-full">
      <LineChart data={data} margin={{ left: 4, right: 12, top: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="week"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tickFormatter={(value: string) => formatShortDate(value)}
        />
        <YAxis tickLine={false} axisLine={false} width={28} tickMargin={4} allowDecimals={false} />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent indicator="line" labelFormatter={(value) => `Week of ${formatShortDate(String(value))}`} />}
        />
        <Line
          dataKey="validated"
          type="monotone"
          stroke="var(--color-validated)"
          strokeWidth={2}
          dot={{ r: 2.5, strokeWidth: 0, fill: "var(--color-validated)" }}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
        <Line
          dataKey="published"
          type="monotone"
          stroke="var(--color-published)"
          strokeWidth={2}
          strokeDasharray="4 3"
          dot={{ r: 2.5, strokeWidth: 0, fill: "var(--color-published)" }}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  );
}

export function RepositoryRiskList({ data }: { data: DashboardData["repositoryRisk"] }) {
  return (
    <ul className="flex flex-col gap-3.5">
      {data.map((repo) => (
        <li key={repo.repositoryId} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={`/app/repositories/${repo.repositoryId}`}
              className="truncate text-sm font-medium hover:text-primary hover:underline"
            >
              {repo.name}
            </Link>
            <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted-foreground">
              {repo.openFindings} open
              {repo.criticalFindings > 0 ? <span className="text-critical">· {repo.criticalFindings} critical</span> : null}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full",
                  repo.riskScore >= 70 ? "bg-critical" : repo.riskScore >= 35 ? "bg-warning" : "bg-success"
                )}
                style={{ width: `${Math.max(4, repo.riskScore)}%` }}
              />
            </div>
            <span className="w-9 shrink-0 text-right text-[11px] font-medium tabular-nums text-muted-foreground">
              {repo.riskScore}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ChartLegendInline() {
  return (
    <span className="hidden items-center gap-3 text-[11px] text-muted-foreground sm:flex">
      <Link href="/app/reviews" className="inline-flex items-center gap-1 hover:text-foreground">
        All reviews <ArrowRightIcon className="size-3" aria-hidden />
      </Link>
    </span>
  );
}
