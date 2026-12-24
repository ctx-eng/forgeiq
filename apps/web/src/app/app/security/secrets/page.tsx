import type { Metadata } from "next";
import Link from "next/link";
import { KeyRoundIcon, ShieldBanIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DemoBadge, DemoNotice, PageHeader, SectionHeading } from "@/components/shared/page";
import { SecurityFindingsTable } from "@/components/security/findings-table";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import type { SecurityFindingCategory } from "@/lib/forgeiq-api/types";

export const metadata: Metadata = { title: "Secrets" };

const SECRET_CATEGORIES: SecurityFindingCategory[] = ["secret"];

export default async function SecretsPage() {
  const api = getForgeIQApi();
  const [findings, repositories, jobs] = await Promise.all([
    api.listSecurityFindings(),
    api.getRepositories(),
    api.listRemediationJobs(),
  ]);

  const remediationByFingerprint: Record<string, string> = {};
  for (const job of jobs) remediationByFingerprint[job.finding.fingerprint] = job.id;

  const secretFindings = findings.filter((finding) => finding.category === "secret");
  const open = secretFindings.filter((finding) => !["resolved", "dismissed"].includes(finding.status));
  const activeCritical = open.filter((finding) => finding.severity === "critical");
  const dismissed = secretFindings.filter((finding) => finding.status === "dismissed");

  const stats = [
    { label: "Secret findings", value: secretFindings.length, hint: `${open.length} open · ${dismissed.length} dismissed` },
    { label: "Active critical secrets", value: activeCritical.length, hint: "Revoke and rotate immediately" },
    { label: "Auto-published fix PRs", value: 0, hint: "Policy forbids publishing secret patches" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Security"
        title="Secrets"
        description="Credentials detected by GitHub secret scanning and local scanners, with validity-based confidence and revocation guidance."
        meta={
          <>
            <DemoBadge />
            <span>{secretFindings.length} secret findings in the demo snapshot</span>
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/security/findings">All findings</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/settings/policies/security">Secret policy</Link>
            </Button>
          </>
        }
      />
      <DemoNotice compact />

      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((stat) => (
          <Card key={stat.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className="text-2xl font-semibold tabular-nums">{stat.value}</span>
              <span className="text-xs text-muted-foreground">{stat.hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <Alert className="border-critical/30 bg-critical/5">
        <ShieldBanIcon aria-hidden />
        <AlertTitle>Secrets are never automatically patched or replaced</AlertTitle>
        <AlertDescription>
          ForgeIQ recommends revocation and rotation and never commits replacement secret material. A secret finding
          cannot enter the remediation publish pipeline: there is no patch, no branch, and no PR. Raw secret values are
          not shown in this interface.
        </AlertDescription>
      </Alert>

      <SecurityFindingsTable
        findings={findings}
        repositories={repositories.map((repo) => ({ id: repo.id, name: repo.name, fullName: repo.fullName }))}
        remediationByFingerprint={remediationByFingerprint}
        fixedCategories={SECRET_CATEGORIES}
      />

      <Card size="sm" className="bg-muted/25">
        <CardHeader>
          <SectionHeading
            title="Revocation workflow"
            description="What operators do when a secret finding is confirmed"
          />
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-2 text-xs leading-relaxed text-muted-foreground">
            <li className="flex items-start gap-2">
              <KeyRoundIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Revoke the credential with the owning provider (GitHub, AWS, Slack, PyPI, …) before touching the repository.
            </li>
            <li className="flex items-start gap-2">
              <KeyRoundIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Issue a replacement through the secret manager and deploy it — never commit it.
            </li>
            <li className="flex items-start gap-2">
              <KeyRoundIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Purge the value from git history, rotate dependent systems, and mark the finding resolved with an audit note.
            </li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
