import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { OrganizationSettingsPanel } from "@/components/settings/organization-settings-panel";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Organization Settings" };

export default async function OrganizationSettingsPage() {
  const api = getForgeIQApi();
  const [organizations, members] = await Promise.all([api.getOrganizations(), api.getTeamMembers()]);
  const organization = organizations[0];
  if (!organization) notFound();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Settings"
        title="Organization"
        description="Organization profile, data processing region, retention, roles, and team membership."
        meta={
          <>
            <DemoBadge />
            <span>
              {organization.name} · {organization.slug} · {organization.plan} plan
            </span>
          </>
        }
      />
      <DemoNotice compact>
        Demo data — profile edits and invitations are validated in the browser and never saved or sent. In production,
        authorized members can manage this organization.
      </DemoNotice>
      <OrganizationSettingsPanel organization={organization} members={members} />
    </div>
  );
}
