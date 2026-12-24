"use client";

import * as React from "react";
import {
  CheckIcon,
  GitPullRequestArrowIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { remediationStateMeta } from "@/components/shared/badges";
import { REMEDIATION_STATE_LABELS } from "@/lib/labels";
import type { RemediationState } from "@/lib/forgeiq-api/types";

type Decision = "pending" | "approved" | "rejected";

export function RemediationActions({
  jobId,
  jobState,
  findingTitle,
  repository,
  targetBranch,
  approvedBy,
}: {
  jobId: string;
  jobState: RemediationState;
  findingTitle: string;
  repository: string;
  targetBranch: string;
  approvedBy: string | null;
}) {
  const [decision, setDecision] = React.useState<Decision>("pending");
  const [approveOpen, setApproveOpen] = React.useState(false);
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [rejectReason, setRejectReason] = React.useState("");
  const [revisionRequested, setRevisionRequested] = React.useState(false);

  const effectiveState: RemediationState =
    jobState === "validated" && decision === "approved"
      ? "approved"
      : jobState === "validated" && decision === "rejected"
        ? "rejected"
        : jobState;
  const approved = effectiveState === "approved" || (jobState === "approved" && decision !== "rejected");
  const rejected = effectiveState === "rejected";
  const approver = approvedBy ?? (decision === "approved" ? "Maya Chen (demo session)" : null);

  const requestRevision = () => {
    setRevisionRequested(true);
    toast.info("Revision request is not available in demo mode", {
      description: "In production this re-queues the remediation job in the ForgeIQ worker. Nothing was queued.",
    });
  };

  if (jobState === "published") {
    return (
      <div className="flex flex-col gap-2 text-xs leading-relaxed text-muted-foreground">
        <p className="font-medium text-foreground">Published — no further actions.</p>
        <p>
          This job is terminal. The fix PR was opened as a draft; ForgeIQ never merges it. Any further changes require a
          new remediation run against the current head commit.
        </p>
      </div>
    );
  }

  if (jobState === "escalated") {
    return (
      <Alert>
        <ShieldAlertIcon aria-hidden />
        <AlertTitle>Escalated — no automated action</AlertTitle>
        <AlertDescription>
          Malware and uncertain findings are escalated to a human security owner. ForgeIQ does not generate, validate, or
          publish patches for escalated jobs.
        </AlertDescription>
      </Alert>
    );
  }

  if (jobState === "failed") {
    return (
      <Alert>
        <TriangleAlertIcon aria-hidden />
        <AlertTitle>Validation failed — no approval possible</AlertTitle>
        <AlertDescription>
          The worker retries failed jobs on the next remediation sweep until the attempt limit is reached. Approval and
          publishing stay disabled for failed jobs.
        </AlertDescription>
      </Alert>
    );
  }

  if (jobState === "rejected") {
    return (
      <Alert>
        <XIcon aria-hidden />
        <AlertTitle>Rejected — terminal state</AlertTitle>
        <AlertDescription>
          This job was rejected (for example because the patch base is stale). Re-running remediation requires the
          ForgeIQ worker.
        </AlertDescription>
      </Alert>
    );
  }

  if (jobState === "planned" || jobState === "patch-generated" || jobState === "validating") {
    return (
      <p className="text-xs leading-relaxed text-muted-foreground">
        Approval unlocks after validation and independent review complete. Current state:{" "}
        <span className="font-medium text-foreground">{remediationStateMeta(jobState).label}</span>.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {rejected ? (
        <Alert variant="destructive">
          <XIcon aria-hidden />
          <AlertTitle>Rejected in this demo session</AlertTitle>
          <AlertDescription>
            No audit record was written. Undo the demo rejection to restore the previous approval state.
          </AlertDescription>
        </Alert>
      ) : approved ? (
        <Alert>
          <CheckIcon aria-hidden />
          <AlertTitle>{decision === "approved" ? "Approval simulated for this demo session" : "Patch already approved"}</AlertTitle>
          <AlertDescription>
            {decision === "approved"
              ? "Nothing was written to the ForgeIQ audit log. Publishing below is disabled in demo mode and no PR will be created."
              : `Approved by ${approver ?? "a previous reviewer"}. You can publish a draft fix PR or reject the patch.`}
          </AlertDescription>
        </Alert>
      ) : (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Validation and independent review passed for <span className="font-mono">{jobId}</span>. A human must approve
          before a draft fix PR can be published.
        </p>
      )}

      <div className="flex flex-col gap-2">
        {!approved && !rejected ? (
          <Button size="sm" onClick={() => setApproveOpen(true)}>
            <CheckIcon data-icon="inline-start" aria-hidden />
            Approve remediation
          </Button>
        ) : null}
        {approved ? (
          <Button size="sm" onClick={() => setPublishOpen(true)}>
            <GitPullRequestArrowIcon data-icon="inline-start" aria-hidden />
            Publish draft fix PR
          </Button>
        ) : null}
        {rejected ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDecision("pending");
              setRevisionRequested(false);
            }}
          >
            <RotateCcwIcon data-icon="inline-start" aria-hidden />
            Undo rejection (demo)
          </Button>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={requestRevision}>
              <RotateCcwIcon data-icon="inline-start" aria-hidden />
              Request revision
            </Button>
            <Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>
              <XIcon data-icon="inline-start" aria-hidden />
              Reject patch
            </Button>
          </>
        )}
      </div>

      {revisionRequested ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Revision requested locally — the job state did not change because no worker queue is connected.
        </p>
      ) : null}

      {!approved ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Publishing stays disabled until the patch is approved.
        </p>
      ) : null}

      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Approve remediation patch</DialogTitle>
            <DialogDescription>
              Approving marks this validated patch as ready to publish as a draft fix PR on {repository} targeting{" "}
              <span className="font-mono">{targetBranch}</span>, and attributes the approval to you in the audit log.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
            <span className="font-medium">{findingTitle}</span>
            <span className="text-muted-foreground">
              Job <span className="font-mono">{jobId}</span> · validated · independent review passed
            </span>
          </div>
          <Alert>
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>Demo mode — nothing is recorded</AlertTitle>
            <AlertDescription>
              No remediation audit event is written and no GitHub action is taken. This simulates the approval state only
              for this browser session.
            </AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setApproveOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setDecision("approved");
                setApproveOpen(false);
                toast.info("Approval simulated for this demo session", {
                  description: "No audit event was written. Publishing is blocked in demo mode.",
                });
              }}
            >
              Approve in demo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject remediation patch</DialogTitle>
            <DialogDescription>
              Rejecting moves the job to <span className="font-mono">rejected</span>. Provide a short reason for the
              audit trail.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`reject-reason-${jobId}`}>Reason</Label>
            <Textarea
              id={`reject-reason-${jobId}`}
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="For example: the proposed change is out of scope for this finding."
              rows={3}
              className="text-xs"
            />
          </div>
          <Alert>
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>Demo mode — rejection is local only</AlertTitle>
            <AlertDescription>Nothing is written to the remediation job store or audit log.</AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={rejectReason.trim().length < 3}
              onClick={() => {
                setDecision("rejected");
                setRejectOpen(false);
                setRejectReason("");
                toast.info("Rejection simulated for this demo session", {
                  description: "No audit event was written and the job store was not changed.",
                });
              }}
            >
              Reject in demo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Publish draft fix PR</DialogTitle>
            <DialogDescription>
              Publishing creates a branch with the validated patch, opens a <span className="font-medium">draft</span> pull
              request on {repository} targeting <span className="font-mono">{targetBranch}</span>, and attaches the{" "}
              <span className="font-mono">forgeiq/remediation-validation</span> check run. It never merges code.
            </DialogDescription>
          </DialogHeader>
          <Alert>
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>Demo mode — no pull request will be created</AlertTitle>
            <AlertDescription>
              Publishing requires an approved GitHub App installation on the ForgeIQ backend. Acknowledging closes this
              dialog without contacting GitHub; job <span className="font-mono">{jobId}</span> stays approved.
            </AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPublishOpen(false);
                toast.info("Demo mode: no pull request was created", {
                  description: "The ForgeIQ backend and GitHub App are not connected in this environment.",
                });
              }}
            >
              Acknowledge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
