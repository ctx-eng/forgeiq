import { CircleCheckIcon, CircleXIcon, ClockIcon, ShieldQuestionIcon } from "lucide-react";
import { TimeAgo } from "@/components/shared/display";
import { REMEDIATION_STATE_LABELS } from "@/lib/labels";
import type { RemediationJobRecord } from "@/lib/forgeiq-api/types";

const PENDING_CHECKS_BY_STATE: Partial<Record<RemediationJobRecord["state"], string[]>> = {
  validating: ["Sandbox execution passes", "Independent review passes"],
};

export function ValidationChecklist({ job }: { job: RemediationJobRecord }) {
  const checks = job.validation?.checks ?? [];
  const passedCount = checks.filter((check) => check.passed).length;
  const pendingChecks = (PENDING_CHECKS_BY_STATE[job.state] ?? []).filter(
    (name) => !checks.some((check) => check.name === name)
  );

  if (!job.validation) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-dashed p-4 text-xs leading-relaxed text-muted-foreground">
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          <ShieldQuestionIcon className="size-4" aria-hidden />
          Validation has not started
        </span>
        <p>
          This job is in <span className="font-medium">{REMEDIATION_STATE_LABELS[job.state]}</span>. Checks run after a
          patch is generated; no results are shown until the worker records them.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium">
          {job.state === "validating"
            ? `Validation in progress — ${checks.length} check${checks.length === 1 ? "" : "s"} recorded`
            : `${passedCount} of ${checks.length} checks passed`}
        </span>
        <span className="text-muted-foreground">
          ran <TimeAgo iso={job.validation.ranAt} />
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {checks.map((check) => (
          <li
            key={check.name}
            className="flex items-start gap-2.5 rounded-lg border bg-background/60 p-2.5"
          >
            {check.passed ? (
              <CircleCheckIcon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            ) : (
              <CircleXIcon className="mt-0.5 size-4 shrink-0 text-critical" aria-hidden />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium">{check.name}</span>
              <span className="text-xs leading-relaxed break-words text-muted-foreground">{check.detail}</span>
            </div>
            <span
              className={
                check.passed
                  ? "shrink-0 text-[11px] font-medium text-success"
                  : "shrink-0 text-[11px] font-medium text-critical"
              }
            >
              {check.passed ? "Passed" : "Failed"}
            </span>
          </li>
        ))}
        {pendingChecks.map((name) => (
          <li key={name} className="flex items-start gap-2.5 rounded-lg border border-dashed bg-muted/20 p-2.5">
            <ClockIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium text-muted-foreground">{name}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                Pending — the worker has not recorded a result for this check yet.
              </span>
            </div>
            <span className="shrink-0 text-[11px] font-medium text-muted-foreground">Pending</span>
          </li>
        ))}
      </ul>
      {job.validation.passed === false && job.state !== "validating" ? (
        <p className="text-xs leading-relaxed text-critical">
          Validation failed. This job cannot be approved or published until the worker re-runs it successfully.
        </p>
      ) : null}
    </div>
  );
}
