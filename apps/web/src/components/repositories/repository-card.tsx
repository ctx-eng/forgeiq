import Link from "next/link";
import { ArrowRightIcon, ClockIcon, GitPullRequestIcon, ShieldAlertIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { SecurityStatusBadge, ToneBadge } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import type { Repository } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

const LANGUAGE_COLORS = ["var(--chart-1)", "var(--chart-3)", "var(--chart-2)", "var(--chart-4)", "var(--chart-5)"];

export function LanguageBar({ languages, className }: { languages: Repository["languages"]; className?: string }) {
  return (
    <div className={cn("flex h-1.5 w-full overflow-hidden rounded-full bg-muted", className)} aria-hidden>
      {languages.map((language, index) => (
        <span
          key={language.name}
          style={{
            width: `${language.percent}%`,
            backgroundColor: LANGUAGE_COLORS[index % LANGUAGE_COLORS.length],
          }}
        />
      ))}
    </div>
  );
}

export function RepositoryCard({ repository }: { repository: Repository }) {
  const analyzed = repository.analysisLanguages.length > 0;
  return (
    <Card className="h-full gap-0 py-0 transition-shadow hover:ring-primary/25">
      <CardContent className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <Link
              href={`/app/repositories/${repository.id}`}
              className="truncate text-base font-semibold tracking-tight hover:text-primary hover:underline"
            >
              {repository.name}
            </Link>
            <span className="truncate text-[11px] text-muted-foreground">{repository.fullName}</span>
          </div>
          <SecurityStatusBadge status={repository.securityStatus} />
        </div>

        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{repository.description}</p>

        <div className="flex flex-wrap items-center gap-1.5">
          <ToneBadge tone="primary">{repository.primaryLanguage}</ToneBadge>
          {repository.frameworks.slice(0, 3).map((framework) => (
            <span key={framework} className="rounded-full border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground">
              {framework}
            </span>
          ))}
          {!analyzed ? (
            <span className="tone tone-high rounded-full border px-2 py-0.5 text-[11px] font-medium">metadata-only</span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <LanguageBar languages={repository.languages} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
            {repository.languages.slice(0, 3).map((language, index) => (
              <span key={language.name} className="inline-flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: LANGUAGE_COLORS[index % LANGUAGE_COLORS.length] }}
                  aria-hidden
                />
                {language.name} {language.percent}%
              </span>
            ))}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/25 p-2.5 text-[11px]">
          <div>
            <dt className="text-muted-foreground">Open findings</dt>
            <dd className="mt-0.5 flex items-center gap-1 text-sm font-semibold tabular-nums">
              {repository.openFindings}
              {repository.criticalFindings > 0 ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-critical">
                  <ShieldAlertIcon className="size-3" aria-hidden />
                  {repository.criticalFindings} critical
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Health score</dt>
            <dd className="mt-0.5 flex items-center gap-2">
              <span className="text-sm font-semibold tabular-nums">{repository.healthScore}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <span
                  className={cn(
                    "block h-full rounded-full",
                    repository.healthScore >= 85 ? "bg-success" : repository.healthScore >= 60 ? "bg-warning" : "bg-critical"
                  )}
                  style={{ width: `${repository.healthScore}%` }}
                />
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Default branch</dt>
            <dd className="mt-0.5 font-mono">{repository.defaultBranch}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Open pull requests</dt>
            <dd className="mt-0.5 flex items-center gap-1 font-medium tabular-nums">
              <GitPullRequestIcon className="size-3" aria-hidden />
              {repository.openPullRequests}
            </dd>
          </div>
        </dl>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px] text-muted-foreground">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="inline-flex items-center gap-1">
              <ClockIcon className="size-3" aria-hidden />
              indexed <TimeAgo iso={repository.lastIndexedAt} />
            </span>
            <span>
              {repository.lastReviewAt ? (
                <>
                  reviewed <TimeAgo iso={repository.lastReviewAt} />
                </>
              ) : (
                "no review yet"
              )}
            </span>
          </span>
          <Link
            href={`/app/repositories/${repository.id}`}
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            Open repository
            <ArrowRightIcon className="size-3" aria-hidden />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
