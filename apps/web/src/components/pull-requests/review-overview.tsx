import {
  ActivityIcon,
  ArrowRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  GaugeIcon,
  MinusIcon,
  ScanSearchIcon,
  ShieldAlertIcon,
  SparklesIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  ReviewStatusBadge,
  RiskBadge,
  SpecialistStatusBadge,
  specialistStatusMeta,
} from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { formatDuration, formatNumber, titleCase } from "@/lib/format";
import type { PRReviewDetail, ReviewSpecialist, SpecialistId } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

const SPECIALIST_ICON: Record<SpecialistId, typeof ShieldAlertIcon> = {
  security: ShieldAlertIcon,
  correctness: CircleAlertIcon,
  reliability: ActivityIcon,
  performance: GaugeIcon,
  testing: ScanSearchIcon,
};

function riskTone(level: PRReviewDetail["run"]["mergeRisk"]["level"]): string {
  if (level === "critical") return "tone-critical";
  if (level === "high") return "tone-high";
  if (level === "medium") return "tone-medium";
  return "tone-low";
}

export function ReviewOverview({ detail }: { detail: PRReviewDetail }) {
  const { run } = detail;
  const risk = run.mergeRisk;
  const completion = Math.round(run.confidence * 100);
  const counts = run.findings.reduce(
    (acc, finding) => {
      if (finding.severity === "critical") acc.critical += 1;
      else if (finding.severity === "high") acc.high += 1;
      else if (finding.severity === "medium") acc.medium += 1;
      else acc.low += 1;
      return acc;
    },
    { critical: 0, high: 0, medium: 0, low: 0 }
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <SparklesIcon className="size-3.5" aria-hidden />
              </span>
              <div className="flex flex-col">
                <h2 className="text-sm font-semibold tracking-tight">Review overview</h2>
                <p className="text-[11px] text-muted-foreground">
                  Run {run.id} · started <TimeAgo iso={run.startedAt} />
                  {run.completedAt ? (
                    <>
                      {" "}
                      · completed <TimeAgo iso={run.completedAt} /> ({formatDuration(run.durationMs)})
                    </>
                  ) : (
                    <> · in progress ({formatDuration(run.durationMs)} elapsed)</>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <ReviewStatusBadge status={run.status} />
              <span className="text-[11px] text-muted-foreground tabular-nums">
                confidence {run.status === "skipped" ? "n/a" : `${completion}%`}
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-foreground/90">{run.summary}</p>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 rounded-lg border bg-background/60 p-3">
              <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Findings</span>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {counts.critical > 0 ? <span className="tone tone-critical rounded-full border px-2 py-0.5">{counts.critical} critical</span> : null}
                {counts.high > 0 ? <span className="tone tone-high rounded-full border px-2 py-0.5">{counts.high} high</span> : null}
                {counts.medium > 0 ? <span className="tone tone-medium rounded-full border px-2 py-0.5">{counts.medium} medium</span> : null}
                {counts.low > 0 ? <span className="tone tone-low rounded-full border px-2 py-0.5">{counts.low} low</span> : null}
                {run.findings.length === 0 ? <span className="text-muted-foreground">No findings</span> : null}
              </div>
              <span className="text-[11px] text-muted-foreground">
                Deterministic rules: {run.deterministicRules.ran} ran · {run.deterministicRules.findings} findings
              </span>
            </div>
            <div className="flex flex-col gap-1.5 rounded-lg border bg-background/60 p-3">
              <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Change impact</span>
              <div className="flex flex-wrap gap-1">
                {run.changeImpact.areas.map((area) => (
                  <span key={area} className="rounded-md border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {area}
                  </span>
                ))}
              </div>
              <span className="text-[11px] text-muted-foreground">{run.changeImpact.filesImpacted} files impacted</span>
            </div>
            <div className="flex flex-col gap-1.5 rounded-lg border bg-background/60 p-3">
              <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Model usage</span>
              <span className="text-xs font-medium">
                {run.modelUsage.provider} · <span className="font-mono text-[11px]">{run.modelUsage.model}</span>
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {run.modelUsage.calls} calls · {formatNumber(run.modelUsage.inputTokens)} in /{" "}
                {formatNumber(run.modelUsage.outputTokens)} out tokens · {formatDuration(run.modelUsage.latencyMs)} latency
              </span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Blast radius</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">{run.changeImpact.blastRadius}</p>
              {run.changeImpact.riskNotes.length > 0 ? (
                <ul className="mt-1 flex flex-col gap-1">
                  {run.changeImpact.riskNotes.map((note) => (
                    <li key={note} className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                      <span className="mt-1.5 size-1 shrink-0 rounded-full bg-warning" aria-hidden />
                      {note}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Positive observations</h3>
              {run.positives.length > 0 ? (
                <ul className="flex flex-col gap-1">
                  {run.positives.map((positive) => (
                    <li key={positive} className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                      <CircleCheckIcon className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                      {positive}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {run.status === "skipped" ? "No positive observations — review specialists did not run." : "No positive observations reported."}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 rounded-lg border bg-background/60 p-3">
            <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Suggested next steps</h3>
            {run.nextSteps.length > 0 ? (
              <ol className="flex flex-col gap-1.5">
                {run.nextSteps.map((step, index) => (
                  <li key={step} className="flex items-start gap-2 text-xs leading-relaxed">
                    <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[9px] font-semibold text-muted-foreground tabular-nums">
                      {index + 1}
                    </span>
                    <span className="text-muted-foreground">{step}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-muted-foreground">No follow-up actions suggested.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <h2 className="text-sm font-semibold tracking-tight">Merge risk assessment</h2>
              <p className="text-[11px] text-muted-foreground">Combines finding severity, scope, and test signal</p>
            </div>
            <RiskBadge level={risk.level} />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <div
              className={cn(
                "tone flex size-20 shrink-0 flex-col items-center justify-center rounded-xl border",
                riskTone(risk.level)
              )}
            >
              <span className="text-2xl font-semibold tabular-nums">{risk.score}</span>
              <span className="text-[10px] font-medium tracking-wide uppercase">/ 100</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className="text-xs leading-relaxed text-muted-foreground">{risk.rationale}</p>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Review confidence</span>
                  <span className="tabular-nums">{run.status === "skipped" ? "Not assessed" : `${completion}%`}</span>
                </div>
                <Progress
                  value={run.status === "skipped" ? 0 : completion}
                  aria-label="Review confidence"
                  className="h-1.5"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Risk factors</h3>
            <ul className="flex flex-col gap-2">
              {risk.factors.map((factor) => (
                <li key={factor.label} className="flex items-start gap-2 rounded-lg border bg-background/60 p-2.5">
                  {factor.impact === "negative" ? (
                    <TrendingDownIcon className="mt-0.5 size-3.5 shrink-0 text-critical" aria-hidden />
                  ) : factor.impact === "positive" ? (
                    <TrendingUpIcon className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                  ) : (
                    <MinusIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs font-medium">{factor.label}</span>
                    <span className="text-[11px] leading-relaxed text-muted-foreground">{factor.detail}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-start gap-1.5 rounded-lg border border-dashed px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
            <ArrowRightIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
            <span>Approval is always manual: publishing a fix PR requires a human reviewer in the Fix Queue.</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function SpecialistCards({ specialists }: { specialists: ReviewSpecialist[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {specialists.map((specialist) => {
        const Icon = SPECIALIST_ICON[specialist.id];
        const meta = specialistStatusMeta(specialist.status);
        return (
          <li key={specialist.id}>
            <Card
              size="sm"
              className={cn(
                "h-full gap-2.5",
                specialist.status === "running" && "ring-primary/40",
                specialist.status === "failed" && "ring-critical/40"
              )}
            >
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      specialist.status === "completed"
                        ? "border-primary/20 bg-primary/10 text-primary"
                        : specialist.status === "running"
                          ? "border-primary/30 bg-primary/15 text-primary"
                          : "border-border bg-muted text-muted-foreground"
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <SpecialistStatusBadge status={specialist.status} />
                </div>
                <div className="mt-1 flex flex-col gap-0.5">
                  <h3 className="text-sm font-semibold tracking-tight">{specialist.label}</h3>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{specialist.description}</p>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground" title={specialist.summary}>
                  {specialist.summary}
                </p>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-muted-foreground">
                    {specialist.findingCount} finding{specialist.findingCount === 1 ? "" : "s"}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {specialist.status === "completed" ? formatDuration(specialist.durationMs) : titleCase(specialist.status)}
                  </span>
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span className="truncate font-mono" title={`${specialist.provider} · ${specialist.model}`}>
                      {specialist.model}
                    </span>
                    <span className="tabular-nums">
                      {specialist.status === "completed" ? `${Math.round(specialist.confidence * 100)}%` : "—"}
                    </span>
                  </div>
                  <Progress
                    value={specialist.status === "completed" ? specialist.confidence * 100 : specialist.status === "running" ? 55 : 0}
                    aria-label={`${specialist.label} specialist confidence`}
                    className="h-1"
                  />
                </div>
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
