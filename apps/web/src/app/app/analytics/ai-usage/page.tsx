import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, InfoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DemoBadge, DemoNotice, PageHeader, SectionHeading } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import { ToneBadge } from "@/components/shared/badges";
import { AiTokensChart } from "@/components/analytics/charts";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { formatCompact, formatNumber, titleCase } from "@/lib/format";
import { SPECIALIST_LABELS } from "@/lib/labels";

export const metadata: Metadata = { title: "AI Usage" };

export default async function AiUsagePage() {
  const [usage, settings] = await Promise.all([
    getForgeIQApi().getAiUsage(),
    getForgeIQApi().getAiProviderSettings(),
  ]);
  const { totals, runtime } = usage;

  const maxProviderCalls = Math.max(1, ...usage.byProvider.map((provider) => provider.calls));
  const maxSpecialistTokens = Math.max(1, ...usage.bySpecialist.map((entry) => entry.tokens));

  const kpis = [
    { label: "Model calls", value: formatNumber(totals.calls), hint: "Across all providers in the snapshot window" },
    { label: "Input tokens", value: formatCompact(totals.inputTokens), hint: `${formatNumber(totals.inputTokens)} prompt + context tokens` },
    { label: "Output tokens", value: formatCompact(totals.outputTokens), hint: `${formatNumber(totals.outputTokens)} generated tokens` },
    { label: "Average latency", value: `${formatNumber(totals.avgLatencyMs)} ms`, hint: "Per provider call" },
    {
      label: "Estimated AI cost",
      value: "Not available",
      hint: "Token pricing is not configured, so no cost is estimated",
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Analytics"
        title="AI usage"
        description="Model calls, token consumption, latency, provider mix, specialist routing, and runtime guardrails for AI review."
        meta={
          <>
            <DemoBadge />
            <span>
              {formatNumber(totals.calls)} calls · {formatCompact(totals.inputTokens + totals.outputTokens)} tokens
            </span>
          </>
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/app/settings/ai">
              AI provider settings
              <ArrowRightIcon data-icon="inline-end" aria-hidden />
            </Link>
          </Button>
        }
      />
      <DemoNotice compact />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{kpi.label}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className={kpi.value === "Not available" ? "text-lg font-semibold text-muted-foreground" : "text-2xl font-semibold tabular-nums"}>
                {kpi.value}
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">{kpi.hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <SectionHeading
              title="Token usage over time"
              description="Input and output tokens per day, last 14 days"
            />
          </CardHeader>
          <CardContent>
            <AiTokensChart data={usage.byDay} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <SectionHeading title="Provider usage" description="Calls, tokens, latency, and error rate per model" />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3.5">
              {usage.byProvider.map((provider) => (
                <li key={`${provider.provider}-${provider.model}`} className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col">
                      <span className="text-sm font-medium">{provider.provider}</span>
                      <span className="truncate font-mono text-[11px] text-muted-foreground">{provider.model}</span>
                    </div>
                    <div className="shrink-0 text-right text-xs tabular-nums">
                      <div className="font-medium">{provider.calls} calls</div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatCompact(provider.inputTokens + provider.outputTokens)} tokens
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/80"
                      style={{ width: `${Math.max(6, (provider.calls / maxProviderCalls) * 100)}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span>avg {formatNumber(provider.avgLatencyMs)} ms</span>
                    <span>error rate {(provider.errorRate * 100).toFixed(1)}%</span>
                    <span title="Token pricing is not configured; cost is not estimated.">cost not priced</span>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <SectionHeading title="Usage by specialist" description="Token share consumed by each review specialist" />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {usage.bySpecialist.map((entry) => (
                <li key={entry.specialist} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>{SPECIALIST_LABELS[entry.specialist]}</span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {entry.calls} calls · {formatCompact(entry.tokens)} tokens
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/80"
                      style={{ width: `${Math.max(6, (entry.tokens / maxSpecialistTokens) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <SectionHeading
              title="Runtime guardrails"
              description="Limits applied to every review run"
              action={
                <ToneBadge tone={runtime.aiReviewOptIn ? "success" : "neutral"} dot>
                  AI review {runtime.aiReviewOptIn ? "enabled" : "opt-in off"}
                </ToneBadge>
              }
            />
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Max model calls</dt>
                <dd className="mt-0.5 font-medium tabular-nums">{runtime.maxModelCalls} per review</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Request timeout</dt>
                <dd className="mt-0.5 font-medium tabular-nums">{formatNumber(runtime.requestTimeoutMs)} ms</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Max retries</dt>
                <dd className="mt-0.5 font-medium tabular-nums">{runtime.maxRetries}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Max output tokens</dt>
                <dd className="mt-0.5 font-medium tabular-nums">{formatNumber(runtime.maxOutputTokens)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">AI input budget</dt>
                <dd className="mt-0.5 font-medium tabular-nums">{formatNumber(runtime.maxInputTokens)} tokens</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Structured output</dt>
                <dd className="mt-0.5 font-medium">{runtime.structuredOutput ? "Required" : "Optional"}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              AI review is opt-in by default: no source excerpt is sent to a provider until an administrator enables it.
              Token pricing is not configured for the connected providers.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <SectionHeading title="Specialist routing" description="Provider and model assigned per specialist" />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2.5">
              {settings.specialistRouting.map((route) => (
                <li key={route.specialist} className="flex items-center justify-between gap-2 rounded-lg border bg-background/60 px-2.5 py-2 text-xs">
                  <span className="font-medium">{SPECIALIST_LABELS[route.specialist]}</span>
                  <span className="min-w-0 text-right">
                    <span className="block truncate font-mono text-[11px]" title={route.model}>
                      {route.model}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{titleCase(route.providerId)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
              <InfoIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
              Routing is read from server-side provider configuration. API keys never reach the browser.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Recent model calls"
            description="Latest provider requests recorded by review specialists"
            action={
              <span className="text-[11px] text-muted-foreground">
                Showing {Math.min(usage.recentCalls.length, 15)} of {usage.recentCalls.length} calls · estimated cost not shown because pricing is not configured
              </span>
            }
          />
        </CardHeader>
        <CardContent>
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[960px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Provider / model</TableHead>
                  <TableHead>Specialist</TableHead>
                  <TableHead>Context</TableHead>
                  <TableHead className="text-right">Input</TableHead>
                  <TableHead className="text-right">Output</TableHead>
                  <TableHead className="text-right">Latency</TableHead>
                  <TableHead className="hidden xl:table-cell">Request</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usage.recentCalls.slice(0, 15).map((call) => (
                  <TableRow key={call.id}>
                    <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                      <TimeAgo iso={call.at} />
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-medium">{call.provider}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{call.model}</div>
                    </TableCell>
                    <TableCell className="text-xs">{SPECIALIST_LABELS[call.specialist]}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {call.repository.split("/")[1]}
                      {call.pullRequestNumber ? (
                        <Link
                          href={`/app/pull-requests/pr-${call.pullRequestNumber}`}
                          className="ml-1 font-mono text-[11px] text-primary hover:underline"
                        >
                          #{call.pullRequestNumber}
                        </Link>
                      ) : (
                        <span className="ml-1 text-[11px]">· no PR</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{formatNumber(call.inputTokens)}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{formatNumber(call.outputTokens)}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{formatNumber(call.latencyMs)} ms</TableCell>
                    <TableCell className="hidden xl:table-cell font-mono text-[11px] text-muted-foreground">{call.requestId}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Estimated AI cost is deliberately omitted: ForgeIQ shows a cost estimate only when per-token pricing is
            configured for every provider in use. Configure pricing in AI provider settings to enable it.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
