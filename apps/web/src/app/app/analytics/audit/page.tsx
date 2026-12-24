import type { Metadata } from "next";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { AuditLogViewer } from "@/components/analytics/audit-log-viewer";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Activity & Audit Logs" };

export default async function AuditPage() {
  const events = await getForgeIQApi().listAuditEvents();

  const counts = [
    { label: "Review events", count: events.filter((event) => event.action.startsWith("review.")).length },
    { label: "Security syncs", count: events.filter((event) => event.action === "sync.completed").length },
    { label: "Remediation events", count: events.filter((event) => event.action.startsWith("remediation.") || event.action.startsWith("patch.") || event.action.startsWith("job.")).length },
    { label: "Approvals & fix PRs", count: events.filter((event) => event.action === "approval.granted" || event.action === "fix-pr.published").length },
    { label: "Governance", count: events.filter((event) => event.action === "finding.dismissed" || event.action === "policy.updated").length },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Analytics"
        title="Activity & audit logs"
        description="Append-only record of review runs, security syncs, remediation lifecycle events, approvals, fix PR publications, and policy changes."
        meta={
          <>
            <DemoBadge />
            <span>
              {events.length} events in the demo snapshot · {events.filter((event) => event.actor.type === "user").length} by people
            </span>
          </>
        }
      />
      <DemoNotice compact>
        Demo data — events mirror the production audit records written by the worker and remediation audit log. In
        production this log is append-only; approvals and fix-PR publications are always attributed to an actor.
      </DemoNotice>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {counts.map((entry) => (
          <Card key={entry.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{entry.label}</span>
            </CardHeader>
            <CardContent>
              <span className="text-2xl font-semibold tabular-nums">{entry.count}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <AuditLogViewer events={events} />
    </div>
  );
}
