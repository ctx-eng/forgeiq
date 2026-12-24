import type { Metadata } from "next";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { ReviewPolicyTabs } from "@/components/settings/review-policy-tabs";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { TimeAgo } from "@/components/shared/display";

export const metadata: Metadata = { title: "Review Policies" };

export default async function ReviewPolicyLayout({ children }: { children: React.ReactNode }) {
  const policy = await getForgeIQApi().getReviewPolicy();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Settings"
        title="Review policy"
        description="How ForgeIQ triggers reviews, which specialists are required, where generated findings are reported, and which dependency and import boundaries are enforced."
        meta={
          <>
            <DemoBadge />
            <span>
              Policy v{policy.version} · updated <TimeAgo iso={policy.updatedAt} /> by {policy.updatedBy} ·{" "}
              {policy.violations.length} evaluated violation{policy.violations.length === 1 ? "" : "s"}
            </span>
          </>
        }
      />
      <DemoNotice compact>
        Demo data — policy edits are validated locally and not saved. In production, changes are versioned, attributed,
        and written to the audit log.
      </DemoNotice>
      <ReviewPolicyTabs />
      {children}
    </div>
  );
}
