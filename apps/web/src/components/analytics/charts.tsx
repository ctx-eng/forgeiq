"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  ComposedChart,
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatCompact, formatShortDate } from "@/lib/format";

const volumeConfig = {
  reviews: { label: "Reviews", color: "var(--chart-1)" },
  findings: { label: "Findings", color: "var(--chart-3)" },
} satisfies ChartConfig;

export function ReviewVolumeChart({ data }: { data: { date: string; reviews: number; findings: number }[] }) {
  return (
    <ChartContainer config={volumeConfig} className="aspect-auto h-64 w-full">
      <ComposedChart data={data} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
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
          content={<ChartTooltipContent labelFormatter={(value) => formatShortDate(String(value))} />}
        />
        <Bar dataKey="reviews" fill="var(--color-reviews)" radius={[3, 3, 0, 0]} barSize={10} isAnimationActive={false} />
        <Line
          dataKey="findings"
          type="monotone"
          stroke="var(--color-findings)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 3 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}

const timeConfig = {
  minutes: { label: "Avg review time (min)", color: "var(--chart-2)" },
} satisfies ChartConfig;

export function ReviewTimeChart({ data }: { data: { date: string; minutes: number }[] }) {
  return (
    <ChartContainer config={timeConfig} className="aspect-auto h-64 w-full">
      <AreaChart data={data} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
        <defs>
          <linearGradient id="fill-review-time" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-minutes)" stopOpacity={0.35} />
            <stop offset="95%" stopColor="var(--color-minutes)" stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={(value: string) => formatShortDate(value)}
        />
        <YAxis tickLine={false} axisLine={false} width={30} tickMargin={4} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(value) => formatShortDate(String(value))}
              formatter={(value) => [`${value} min`, "Avg review time"]}
            />
          }
        />
        <Area
          dataKey="minutes"
          type="monotone"
          stroke="var(--color-minutes)"
          strokeWidth={2}
          fill="url(#fill-review-time)"
          dot={false}
          activeDot={{ r: 3 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}

const tokensConfig = {
  inputTokens: { label: "Input tokens", color: "var(--chart-1)" },
  outputTokens: { label: "Output tokens", color: "var(--chart-3)" },
} satisfies ChartConfig;

export function AiTokensChart({ data }: { data: { date: string; inputTokens: number; outputTokens: number }[] }) {
  return (
    <ChartContainer config={tokensConfig} className="aspect-auto h-64 w-full">
      <BarChart data={data} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={(value: string) => formatShortDate(value)}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={40}
          tickMargin={4}
          tickFormatter={(value: number) => formatCompact(value)}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(value) => formatShortDate(String(value))}
              formatter={(value, name) => [formatCompact(Number(value)), name === "inputTokens" ? "Input tokens" : "Output tokens"]}
            />
          }
        />
        <Bar dataKey="inputTokens" stackId="tokens" fill="var(--color-inputTokens)" radius={[0, 0, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="outputTokens" stackId="tokens" fill="var(--color-outputTokens)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}
