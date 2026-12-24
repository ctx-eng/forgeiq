"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatShortDate } from "@/lib/format";
import type { SecurityOverview } from "@/lib/forgeiq-api/types";

const config = {
  critical: { label: "Critical", color: "var(--chart-4)" },
  high: { label: "High", color: "var(--chart-3)" },
  medium: { label: "Medium", color: "var(--chart-1)" },
  low: { label: "Low", color: "var(--chart-5)" },
} satisfies ChartConfig;

const SERIES: { key: keyof SecurityOverview["trend"][number] & string; color: string }[] = [
  { key: "low", color: "var(--color-low)" },
  { key: "medium", color: "var(--color-medium)" },
  { key: "high", color: "var(--color-high)" },
  { key: "critical", color: "var(--color-critical)" },
];

export function SecurityTrendChart({ data }: { data: SecurityOverview["trend"] }) {
  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <AreaChart data={data} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={32}
          tickFormatter={(value: string) => formatShortDate(value)}
        />
        <YAxis tickLine={false} axisLine={false} width={28} tickMargin={4} allowDecimals={false} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              indicator="dot"
              labelFormatter={(value) => formatShortDate(String(value))}
            />
          }
        />
        {SERIES.map((series) => (
          <Area
            key={series.key}
            dataKey={series.key}
            type="monotone"
            stackId="severity"
            stroke={series.color}
            strokeWidth={1.5}
            fill={series.color}
            fillOpacity={0.28}
            isAnimationActive={false}
          />
        ))}
      </AreaChart>
    </ChartContainer>
  );
}

export function SecurityTrendLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      {(["critical", "high", "medium", "low"] as const).map((key) => (
        <span key={key} className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ backgroundColor: `var(--chart-${key === "critical" ? 4 : key === "high" ? 3 : key === "medium" ? 1 : 5})` }} aria-hidden />
          {key.charAt(0).toUpperCase() + key.slice(1)}
        </span>
      ))}
    </div>
  );
}
