import type { Metadata } from "next";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { SecurityPolicyForm } from "@/components/settings/security-policy-form";
import { TimeAgo } from "@/components/shared/display";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Security Policy" };

export default async function SecurityPolicyPage() {
  const policy = await getForgeIQApi().getSecurityPolicy();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Settings"
        title="Security policy"
        description="Remediation guardrails, sweep limits, disclosure and retention rules for security findings and fix PRs."
        meta={
          <>
            <DemoBadge />
            <span>
              Policy v{policy.version} · updated <TimeAgo iso={policy.updatedAt} /> by {policy.updatedBy}
            </span>
          </>
        }
      />
      <DemoNotice compact>
        Demo data — edits are validated in the browser and not saved. Non-negotiable guardrails are locked and cannot be
        disabled by configuration.
      </DemoNotice>
      <SecurityPolicyForm policy={policy} />
    </div>
  );
}
