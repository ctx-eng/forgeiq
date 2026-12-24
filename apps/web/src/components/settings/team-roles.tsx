import { ToneBadge, type Tone } from "@/components/shared/badges";
import type { InvitableRole, TeamRole } from "@/lib/forgeiq-api/types";

export const INVITABLE_ROLES: InvitableRole[] = ["Admin", "Maintainer", "Member", "Auditor"];

export const TEAM_ROLE_ORDER: Record<TeamRole, number> = {
  Owner: 0,
  Admin: 1,
  Maintainer: 2,
  Member: 3,
  Auditor: 4,
};

export const TEAM_ROLE_TONES: Record<TeamRole, Tone> = {
  Owner: "primary",
  Admin: "info",
  Maintainer: "success",
  Member: "neutral",
  Auditor: "medium",
};

export const TEAM_ROLE_PERMISSIONS: { role: TeamRole; description: string }[] = [
  { role: "Owner", description: "Full control, including billing and organization deletion." },
  { role: "Admin", description: "Manage integrations, providers, policies, and team members." },
  { role: "Maintainer", description: "Approve and publish remediation fix PRs." },
  { role: "Member", description: "Trigger and read reviews, triage findings, request remediation." },
  { role: "Auditor", description: "Read-only access to findings, policies, and audit logs." },
];

export function roleDescription(role: TeamRole): string {
  return TEAM_ROLE_PERMISSIONS.find((item) => item.role === role)?.description ?? "";
}

export function TeamRoleBadge({ role }: { role: TeamRole }) {
  return <ToneBadge tone={TEAM_ROLE_TONES[role]}>{role}</ToneBadge>;
}
