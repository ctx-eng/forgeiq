import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { SyncAlertsButton } from "@/components/security/sync-alerts-button";
import { SecurityFindingsTable } from "@/components/security/findings-table";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Security Findings" };

interface PageProps {
  searchParams: Promise<{ severity?: string; finding?: string }>;
}

export default async function SecurityFindingsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const api = getForgeIQApi();
  const [findings, repositories, jobs] = await Promise.all([
    api.listSecurityFindings(),
    api.getRepositories(),
    api.listRemediationJobs(),
  ]);

  const remediationByFingerprint: Record<string, string> = {};
  for (const job of jobs) {
    remediationByFingerprint[job.finding.fingerprint] = job.id;
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Security"
        title="Findings"
        description="Every normalized security finding across repositories, providers, and lifecycle states, with evidence and status history."
        meta={
          <>
            <DemoBadge />
            <span>
              {findings.length} tracked findings · {findings.filter((finding) => finding.status !== "resolved" && finding.status !== "dismissed").length} open
            </span>
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/security">Security overview</Link>
            </Button>
            <SyncAlertsButton />
          </>
        }
      />
      <DemoNotice compact />
      <SecurityFindingsTable
        findings={findings}
        repositories={repositories.map((repo) => ({ id: repo.id, name: repo.name, fullName: repo.fullName }))}
        remediationByFingerprint={remediationByFingerprint}
        initialFindingId={params.finding ?? null}
        initialSeverity={params.severity ?? null}
      />
    </div>
  );
}
