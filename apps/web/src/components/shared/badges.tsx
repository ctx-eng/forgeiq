import type {
  AIReviewStatus,
  CIStatus,
  FindingResolution,
  PullRequest,
  RemediationState,
  ReviewFinding,
  RiskLevel,
  SecurityFindingStatus,
  Severity,
  SpecialistStatus,
} from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";
import { titleCase } from "@/lib/format";

export type Tone = "critical" | "high" | "medium" | "low" | "info" | "success" | "primary" | "neutral";

export const toneBgClass: Record<Tone, string> = {
  critical: "bg-critical",
  high: "bg-warning",
  medium: "bg-warning/70",
  low: "bg-muted-foreground/60",
  info: "bg-info",
  success: "bg-success",
  primary: "bg-primary",
  neutral: "bg-muted-foreground/40",
};

export function ToneBadge({
  tone,
  children,
  dot = false,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "tone inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[11px] leading-none font-medium whitespace-nowrap",
        `tone-${tone}`,
        className
      )}
    >
      {dot ? <span className="tone-dot size-1.5 shrink-0 rounded-full" /> : null}
      {children}
    </span>
  );
}

export const SEVERITY_TONE: Record<Severity, Tone> = {
  critical: "critical",
  high: "high",
  medium: "medium",
  low: "low",
  info: "neutral",
};

export function severityTone(severity: Severity): Tone {
  return SEVERITY_TONE[severity];
}

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <ToneBadge tone={severityTone(severity)} dot className={className}>
      {titleCase(severity)}
    </ToneBadge>
  );
}

export function RiskBadge({ level, className }: { level: RiskLevel; className?: string }) {
  const tone: Tone = level === "critical" ? "critical" : level === "high" ? "high" : level === "medium" ? "medium" : "low";
  return (
    <ToneBadge tone={tone} dot className={className}>
      {titleCase(level)} risk
    </ToneBadge>
  );
}

const REVIEW_STATUS: Record<AIReviewStatus, { tone: Tone; label: string }> = {
  queued: { tone: "neutral", label: "Queued" },
  running: { tone: "primary", label: "Reviewing" },
  completed: { tone: "success", label: "Completed" },
  failed: { tone: "critical", label: "Failed" },
  skipped: { tone: "neutral", label: "Skipped" },
};

export function ReviewStatusBadge({ status, className }: { status: AIReviewStatus; className?: string }) {
  const entry = REVIEW_STATUS[status];
  return (
    <ToneBadge tone={entry.tone} dot className={className}>
      {entry.label}
    </ToneBadge>
  );
}

const CI_STATUS: Record<CIStatus, { tone: Tone; label: string }> = {
  passing: { tone: "success", label: "CI passing" },
  failing: { tone: "critical", label: "CI failing" },
  pending: { tone: "medium", label: "CI pending" },
  neutral: { tone: "neutral", label: "CI neutral" },
};

export function CIStatusBadge({ status, className }: { status: CIStatus; className?: string }) {
  const entry = CI_STATUS[status];
  return (
    <ToneBadge tone={entry.tone} dot className={className}>
      {entry.label}
    </ToneBadge>
  );
}

export function CIStatusDot({ status, className }: { status: CIStatus; className?: string }) {
  const entry = CI_STATUS[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)} title={entry.label}>
      <span className={cn("size-2 rounded-full", toneBgClass[entry.tone])} />
      <span className="sr-only">{entry.label}</span>
    </span>
  );
}

export function SecurityStatusBadge({
  status,
  className,
}: {
  status: "healthy" | "attention" | "critical";
  className?: string;
}) {
  if (status === "critical") {
    return (
      <ToneBadge tone="critical" dot className={className}>
        Critical
      </ToneBadge>
    );
  }
  if (status === "attention") {
    return (
      <ToneBadge tone="high" dot className={className}>
        Needs attention
      </ToneBadge>
    );
  }
  return (
    <ToneBadge tone="success" dot className={className}>
      Healthy
    </ToneBadge>
  );
}

const REMEDIATION_STATE: Record<RemediationState, { tone: Tone; label: string }> = {
  planned: { tone: "neutral", label: "Planned" },
  "patch-generated": { tone: "info", label: "Patch generated" },
  validating: { tone: "primary", label: "Validating" },
  validated: { tone: "success", label: "Validated" },
  approved: { tone: "success", label: "Approved" },
  published: { tone: "success", label: "Published" },
  failed: { tone: "critical", label: "Failed" },
  rejected: { tone: "critical", label: "Rejected" },
  escalated: { tone: "high", label: "Escalated" },
};

export function remediationStateMeta(state: RemediationState): { tone: Tone; label: string } {
  return REMEDIATION_STATE[state];
}

export function RemediationStateBadge({ state, className }: { state: RemediationState; className?: string }) {
  const entry = REMEDIATION_STATE[state];
  return (
    <ToneBadge tone={entry.tone} dot className={className}>
      {entry.label}
    </ToneBadge>
  );
}

const SECURITY_STATUS: Record<SecurityFindingStatus, { tone: Tone; label: string }> = {
  open: { tone: "high", label: "Open" },
  triaged: { tone: "primary", label: "Triaged" },
  "fix-proposed": { tone: "info", label: "Fix proposed" },
  "fix-validated": { tone: "success", label: "Fix validated" },
  "pr-open": { tone: "success", label: "Fix PR open" },
  resolved: { tone: "neutral", label: "Resolved" },
  dismissed: { tone: "low", label: "Dismissed" },
};

export function FindingStatusBadge({ status, className }: { status: SecurityFindingStatus; className?: string }) {
  const entry = SECURITY_STATUS[status];
  return (
    <ToneBadge tone={entry.tone} dot className={className}>
      {entry.label}
    </ToneBadge>
  );
}

export function ResolutionBadge({ resolution, className }: { resolution: FindingResolution; className?: string }) {
  if (resolution === "resolved") {
    return (
      <ToneBadge tone="success" dot className={className}>
        Resolved
      </ToneBadge>
    );
  }
  if (resolution === "dismissed") {
    return (
      <ToneBadge tone="neutral" dot className={className}>
        Dismissed
      </ToneBadge>
    );
  }
  return (
    <ToneBadge tone="high" dot className={className}>
      Open
    </ToneBadge>
  );
}

const SPECIALIST_STATUS: Record<SpecialistStatus, { tone: Tone; label: string }> = {
  completed: { tone: "success", label: "Completed" },
  running: { tone: "primary", label: "Running" },
  queued: { tone: "neutral", label: "Queued" },
  skipped: { tone: "neutral", label: "Skipped" },
  failed: { tone: "critical", label: "Failed" },
};

export function SpecialistStatusBadge({ status, className }: { status: SpecialistStatus; className?: string }) {
  const entry = SPECIALIST_STATUS[status];
  return (
    <ToneBadge tone={entry.tone} dot className={className}>
      {entry.label}
    </ToneBadge>
  );
}

export function specialistStatusMeta(status: SpecialistStatus): { tone: Tone; label: string } {
  return SPECIALIST_STATUS[status];
}

export function SeverityIconDot({ finding, className }: { finding: Pick<ReviewFinding, "severity">; className?: string }) {
  return (
    <span
      className={cn("inline-block size-2 rounded-full", toneBgClass[SEVERITY_TONE[finding.severity]], className)}
      aria-hidden
    />
  );
}
