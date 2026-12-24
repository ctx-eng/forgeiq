import { remediationStateMeta, toneBgClass } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import { REMEDIATION_STATE_LABELS } from "@/lib/labels";
import type { RemediationJobRecord } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

export function RemediationTimeline({ history }: { history: RemediationJobRecord["history"] }) {
  return (
    <ol className="flex flex-col gap-0">
      {history.map((entry, index) => {
        const meta = remediationStateMeta(entry.to);
        return (
          <li key={`${entry.to}-${entry.at}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
            {index < history.length - 1 ? (
              <span className="absolute top-5 left-[7px] h-[calc(100%-12px)] w-px bg-border" aria-hidden />
            ) : null}
            <span className="relative mt-1.5 flex size-3.5 shrink-0 items-center justify-center rounded-full bg-card ring-1 ring-border">
              <span className={cn("size-2 rounded-full", toneBgClass[meta.tone])} aria-hidden />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-xs font-medium">
                  {entry.from ? `${REMEDIATION_STATE_LABELS[entry.from]} → ` : "Created → "}
                  {REMEDIATION_STATE_LABELS[entry.to]}
                </span>
                <TimeAgo iso={entry.at} className="ml-auto text-[11px] text-muted-foreground" />
              </div>
              <span className="text-[11px] text-muted-foreground">{entry.actor}</span>
              {entry.note ? <p className="text-xs leading-relaxed text-muted-foreground">{entry.note}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
