"use client";

import * as React from "react";
import Link from "next/link";
import {
  ActivityIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  CopyIcon,
  ExternalLinkIcon,
  GaugeIcon,
  MessageSquareIcon,
  RotateCcwIcon,
  ScanSearchIcon,
  ShieldAlertIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ResolutionBadge, SeverityBadge } from "@/components/shared/badges";
import { TimeAgo } from "@/components/shared/display";
import type { FindingComment, FindingResolution, ReviewFinding, SpecialistId } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

const SPECIALIST_ICON: Record<SpecialistId, typeof ShieldAlertIcon> = {
  security: ShieldAlertIcon,
  correctness: CircleAlertIcon,
  reliability: ActivityIcon,
  performance: GaugeIcon,
  testing: ScanSearchIcon,
};

const SPECIALIST_LABEL: Record<SpecialistId, string> = {
  security: "Security",
  correctness: "Correctness",
  reliability: "Reliability",
  performance: "Performance",
  testing: "Testing",
};

const DISMISS_REASONS = [
  "False positive",
  "Accepted risk",
  "Too noisy for this change",
  "Out of scope",
  "Duplicate of another finding",
] as const;

export function FindingCard({
  finding,
  resolution,
  selected,
  expanded,
  comments,
  prHtmlUrl,
  onToggle,
  onResolve,
  onReopen,
  onDismiss,
  onAddComment,
}: {
  finding: ReviewFinding;
  resolution: FindingResolution;
  selected: boolean;
  expanded: boolean;
  comments: FindingComment[];
  prHtmlUrl: string;
  onToggle: () => void;
  onResolve: () => void;
  onReopen: () => void;
  onDismiss: (reason: string, note: string) => void;
  onAddComment: (body: string) => void;
}) {
  const Icon = SPECIALIST_ICON[finding.specialist];
  const [dismissOpen, setDismissOpen] = React.useState(false);
  const [dismissReason, setDismissReason] = React.useState("");
  const [dismissNote, setDismissNote] = React.useState("");
  const [commentDraft, setCommentDraft] = React.useState("");
  const detailsId = `finding-details-${finding.id}`;

  const copyPatch = async () => {
    try {
      await navigator.clipboard.writeText(finding.suggestedPatch || finding.evidence);
      toast.success("Suggested patch copied to clipboard");
    } catch {
      toast.error("Clipboard is unavailable", {
        description: "Select the patch text and copy it manually.",
      });
    }
  };

  const submitComment = () => {
    const body = commentDraft.trim();
    if (!body) return;
    onAddComment(body);
    setCommentDraft("");
  };

  return (
    <li
      id={`finding-${finding.id}`}
      className={cn(
        "scroll-mt-24 rounded-lg border bg-background/60 transition-colors",
        selected && "border-primary/50 ring-2 ring-primary/30",
        resolution !== "open" && "bg-muted/30"
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={detailsId}
        aria-label={`${expanded ? "Collapse" : "Expand"} finding: ${finding.title}`}
        className="flex w-full items-start gap-2.5 rounded-lg p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={cn(
            "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border",
            finding.severity === "critical"
              ? "border-critical/25 bg-critical/10 text-critical"
              : finding.severity === "high"
                ? "border-warning/30 bg-warning/12 text-warning"
                : "border-border bg-muted text-muted-foreground"
          )}
        >
          <Icon className="size-3.5" aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <SeverityBadge severity={finding.severity} />
            {resolution !== "open" ? <ResolutionBadge resolution={resolution} /> : null}
            <span className="text-[11px] text-muted-foreground">{SPECIALIST_LABEL[finding.specialist]}</span>
          </span>
          <span className={cn("text-sm leading-snug font-medium", resolution !== "open" && "text-muted-foreground line-through decoration-border")}>
            {finding.title}
          </span>
          <span className="truncate font-mono text-[11px] text-muted-foreground" title={`${finding.path}:${finding.startLine}`}>
            {finding.path}:{finding.startLine}
            {finding.endLine > finding.startLine ? `–${finding.endLine}` : ""}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            <span>{Math.round(finding.confidence * 100)}% confidence</span>
            <span aria-hidden>·</span>
            <span>{finding.source === "ai" ? "AI specialist" : "deterministic rule"}</span>
            <span aria-hidden>·</span>
            <span className="max-w-[9rem] truncate font-mono">{finding.ruleId}</span>
          </span>
        </span>
        <ChevronDownIcon
          className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-180")}
          aria-hidden
        />
      </button>

      {expanded ? (
        <div id={detailsId} className="flex flex-col gap-3.5 border-t px-3 pt-3 pb-3 text-xs">
          <p className="text-[13px] leading-relaxed text-foreground/90">{finding.message}</p>

          <section className="flex flex-col gap-1">
            <h4 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Why this matters</h4>
            <p className="leading-relaxed text-muted-foreground">{finding.whyItMatters}</p>
          </section>

          <section className="flex flex-col gap-1">
            <h4 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Exact source evidence</h4>
            <pre className="scrollbar-thin overflow-x-auto rounded-md border bg-muted/60 p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
              <code>{finding.evidence}</code>
            </pre>
          </section>

          <section className="flex flex-col gap-1">
            <h4 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Suggested solution</h4>
            <p className="leading-relaxed text-muted-foreground">{finding.recommendation}</p>
            {finding.suggestedPatch ? (
              <pre className="scrollbar-thin mt-1 overflow-x-auto rounded-md border bg-muted/60 p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                <code>{finding.suggestedPatch}</code>
              </pre>
            ) : null}
          </section>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-md border bg-muted/30 p-2.5 text-[11px]">
            <div>
              <dt className="text-muted-foreground">Specialist</dt>
              <dd className="font-medium">{SPECIALIST_LABEL[finding.specialist]}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Confidence</dt>
              <dd className="font-medium tabular-nums">{Math.round(finding.confidence * 100)}%</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Rule</dt>
              <dd className="truncate font-mono" title={finding.ruleId}>
                {finding.ruleId}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Fingerprint</dt>
              <dd className="truncate font-mono" title={finding.fingerprint}>
                {finding.fingerprint.slice(0, 12)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-1.5">
            {resolution === "open" ? (
              <>
                <Button size="xs" variant="outline" onClick={onResolve}>
                  <CheckIcon data-icon="inline-start" aria-hidden />
                  Mark resolved
                </Button>
                <Button size="xs" variant="outline" onClick={() => setDismissOpen(true)}>
                  <XIcon data-icon="inline-start" aria-hidden />
                  Dismiss
                </Button>
              </>
            ) : (
              <Button size="xs" variant="outline" onClick={onReopen}>
                <RotateCcwIcon data-icon="inline-start" aria-hidden />
                Reopen finding
              </Button>
            )}
            <Button size="xs" variant="outline" onClick={copyPatch}>
              <CopyIcon data-icon="inline-start" aria-hidden />
              Copy patch
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                toast.info("Remediation task needs the ForgeIQ worker", {
                  description:
                    "Demo mode: no remediation job was created. Review existing fixture jobs in the Fix Queue.",
                })
              }
            >
              <WrenchIcon data-icon="inline-start" aria-hidden />
              Generate remediation task
            </Button>
            <Button size="xs" variant="ghost" asChild>
              <Link href={`${prHtmlUrl}/files`} target="_blank" rel="noopener noreferrer">
                <ExternalLinkIcon data-icon="inline-start" aria-hidden />
                Open in GitHub
              </Link>
            </Button>
          </div>

          <section className="flex flex-col gap-2 border-t pt-3">
            <h4 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              <MessageSquareIcon className="size-3" aria-hidden />
              Comments ({comments.length})
            </h4>
            {comments.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {comments.map((comment) => (
                  <li key={comment.id} className="rounded-md border bg-muted/30 p-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-foreground">{comment.author}</span>
                      <TimeAgo iso={comment.at} className="text-muted-foreground" />
                    </div>
                    <p className="mt-1 leading-relaxed text-muted-foreground">{comment.body}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-muted-foreground">No comments on this finding yet.</p>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`comment-${finding.id}`} className="text-[11px] font-medium text-muted-foreground">
                Add a comment
              </Label>
              <Textarea
                id={`comment-${finding.id}`}
                value={commentDraft}
                onChange={(event) => setCommentDraft(event.target.value)}
                placeholder="Share context with your team about this finding…"
                className="min-h-14 text-xs"
                rows={2}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    submitComment();
                  }
                }}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-muted-foreground">Demo mode: stored in this browser session only.</span>
                <Button size="xs" onClick={submitComment} disabled={commentDraft.trim().length === 0}>
                  Add comment
                </Button>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      <Dialog open={dismissOpen} onOpenChange={setDismissOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dismiss finding</DialogTitle>
            <DialogDescription>
              Dismissing records a reason in this demo session. In production the dismissal is written to the findings
              store and audit log — it is not written anywhere here.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`dismiss-reason-${finding.id}`}>Reason</Label>
              <Select value={dismissReason} onValueChange={setDismissReason}>
                <SelectTrigger id={`dismiss-reason-${finding.id}`} className="w-full">
                  <SelectValue placeholder="Select a reason…">{dismissReason || undefined}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {DISMISS_REASONS.map((reason) => (
                      <SelectItem key={reason} value={reason}>
                        {reason}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`dismiss-note-${finding.id}`}>Note (optional)</Label>
              <Textarea
                id={`dismiss-note-${finding.id}`}
                value={dismissNote}
                onChange={(event) => setDismissNote(event.target.value)}
                placeholder="Why are you dismissing this finding?"
                rows={3}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDismissOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!dismissReason}
              onClick={() => {
                onDismiss(dismissReason, dismissNote.trim());
                setDismissOpen(false);
                setDismissReason("");
                setDismissNote("");
              }}
            >
              Dismiss finding
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
