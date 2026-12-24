"use client";

import * as React from "react";
import {
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  MailIcon,
  MoreHorizontalIcon,
  SearchIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
  UserCogIcon,
  UserMinusIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SectionHeading } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import type { InvitableRole, TeamInvitation, TeamMember, TeamRole } from "@/lib/forgeiq-api/types";
import { INVITABLE_ROLES, TEAM_ROLE_ORDER, TeamRoleBadge, roleDescription } from "./team-roles";

const ROLE_FILTERS: ("all" | TeamRole)[] = ["all", "Owner", "Admin", "Maintainer", "Member", "Auditor"];

const SORT_OPTIONS = [
  { value: "role", label: "Sort: Role" },
  { value: "recent", label: "Sort: Recently active" },
  { value: "name", label: "Sort: Name" },
] as const;

type SortKey = (typeof SORT_OPTIONS)[number]["value"];

function expiresLabel(expiresAt: string, now: number): { text: string; urgent: boolean } {
  const msLeft = new Date(expiresAt).getTime() - now;
  if (msLeft <= 0) return { text: "Expired", urgent: true };
  const hoursLeft = msLeft / 3_600_000;
  if (hoursLeft < 1) return { text: "Expires in under an hour", urgent: true };
  if (hoursLeft < 24) return { text: `Expires in ${Math.floor(hoursLeft)}h`, urgent: true };
  const daysLeft = Math.floor(hoursLeft / 24);
  return { text: `Expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`, urgent: daysLeft < 2 };
}

export function TeamMembersPanel({
  members: initialMembers,
  invitations: initialInvitations,
}: {
  members: TeamMember[];
  invitations: TeamInvitation[];
}) {
  const [members, setMembers] = React.useState(initialMembers);
  const [invitations, setInvitations] = React.useState(initialInvitations);
  const [search, setSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<"all" | TeamRole>("all");
  const [sort, setSort] = React.useState<SortKey>("role");

  const [roleTarget, setRoleTarget] = React.useState<TeamMember | null>(null);
  const [nextRole, setNextRole] = React.useState<InvitableRole>("Member");
  const [removeTarget, setRemoveTarget] = React.useState<TeamMember | null>(null);
  const [revokeTarget, setRevokeTarget] = React.useState<TeamInvitation | null>(null);

  const now = Date.now();
  const owners = members.filter((member) => member.role === "Owner").length;
  const elevated = members.filter((member) => member.role === "Owner" || member.role === "Admin").length;
  const withTwoFactor = members.filter((member) => member.twoFactor).length;
  const withoutTwoFactor = members.filter((member) => !member.twoFactor);

  const query = search.trim().toLowerCase();
  const filtersActive = query.length > 0 || roleFilter !== "all";

  const visibleMembers = React.useMemo(() => {
    const filtered = members.filter((member) => {
      const matchesQuery =
        query.length === 0 ||
        member.name.toLowerCase().includes(query) ||
        member.email.toLowerCase().includes(query) ||
        member.repositories.toLowerCase().includes(query);
      const matchesRole = roleFilter === "all" || member.role === roleFilter;
      return matchesQuery && matchesRole;
    });
    return [...filtered].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "recent") return new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime();
      return TEAM_ROLE_ORDER[a.role] - TEAM_ROLE_ORDER[b.role] || a.name.localeCompare(b.name);
    });
  }, [members, query, roleFilter, sort]);

  const clearFilters = () => {
    setSearch("");
    setRoleFilter("all");
  };

  const openRoleDialog = (member: TeamMember) => {
    setRoleTarget(member);
    setNextRole(member.role === "Owner" ? "Admin" : member.role);
  };

  const confirmRoleChange = () => {
    if (!roleTarget) return;
    const { id, name } = roleTarget;
    setMembers((current) => current.map((member) => (member.id === id ? { ...member, role: nextRole } : member)));
    setRoleTarget(null);
    toast.info("Role change was not saved", {
      description: `${name} now shows as ${nextRole} in this browser session only. No audit event was written and the backend was not updated.`,
    });
  };

  const confirmRemove = () => {
    if (!removeTarget) return;
    const { id, name } = removeTarget;
    setMembers((current) => current.filter((member) => member.id !== id));
    setRemoveTarget(null);
    toast.info("Member removal was not saved", {
      description: `${name} was removed from this browser session only. In production this is audited and revokes repository access.`,
    });
  };

  const confirmRevoke = () => {
    if (!revokeTarget) return;
    const { id, email } = revokeTarget;
    setInvitations((current) => current.filter((invite) => invite.id !== id));
    setRevokeTarget(null);
    toast.info("Invitation revocation was not saved", {
      description: `The pending invite for ${email} was hidden in this browser session only. No email was sent and nothing was written to the audit log.`,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Members", value: members.length, hint: "Across all roles in this organization" },
          { label: "Admins & owners", value: elevated, hint: `${owners} owner${owners === 1 ? "" : "s"} with full control` },
          {
            label: "Two-factor coverage",
            value: members.length > 0 ? `${Math.round((withTwoFactor / members.length) * 100)}%` : "—",
            hint: `${withTwoFactor} of ${members.length} members enrolled`,
          },
          { label: "Pending invitations", value: invitations.length, hint: "Awaiting acceptance or expiry" },
        ].map((stat) => (
          <Card key={stat.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className="text-2xl font-semibold tabular-nums">{stat.value}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{stat.hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Pending invitations"
            description="Invitations expire after seven days. Revoking one immediately invalidates the invitation link."
          />
        </CardHeader>
        <CardContent>
          {invitations.length === 0 ? (
            <Empty className="rounded-lg border border-dashed py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MailIcon aria-hidden />
                </EmptyMedia>
                <EmptyTitle>No pending invitations</EmptyTitle>
                <EmptyDescription>
                  Everyone who was invited has accepted or the invitation expired. Use “Invite member” to add someone new.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="flex flex-col divide-y">
              {invitations.map((invite) => {
                const expiry = expiresLabel(invite.expiresAt, now);
                return (
                  <li
                    key={invite.id}
                    className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground ring-1 ring-border">
                        <MailIcon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium">{invite.email}</span>
                          <TeamRoleBadge role={invite.role} />
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                          Invited by {invite.invitedBy} <TimeAgo iso={invite.invitedAt} /> · Access: {invite.repositoryAccess}
                        </p>
                        <p
                          className={
                            expiry.urgent
                              ? "mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-warning"
                              : "mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground"
                          }
                        >
                          <ClockIcon className="size-3" aria-hidden />
                          {expiry.text}
                        </p>
                      </div>
                    </div>
                    <Button variant="outline" size="sm" className="self-start sm:self-center" onClick={() => setRevokeTarget(invite)}>
                      Revoke
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Members"
            description="People with access to this organization and the role that decides what they can approve"
          />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <InputGroup className="lg:max-w-sm">
              <InputGroupAddon>
                <SearchIcon aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search name, email, or repository…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Search team members"
              />
              {search ? (
                <InputGroupAddon align="inline-end">
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                    aria-label="Clear search"
                  >
                    <XIcon className="size-3.5" aria-hidden />
                  </button>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <Select value={roleFilter} onValueChange={(value) => setRoleFilter(value as "all" | TeamRole)}>
                <SelectTrigger size="sm" className="w-[140px]" aria-label="Filter by role">
                  <SelectValue>{roleFilter === "all" ? "All roles" : roleFilter}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {ROLE_FILTERS.map((role) => (
                      <SelectItem key={role} value={role}>
                        {role === "all" ? "All roles" : role}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={(value) => setSort(value as SortKey)}>
                <SelectTrigger size="sm" className="w-[180px]" aria-label="Sort members">
                  <SelectValue>{SORT_OPTIONS.find((option) => option.value === sort)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {SORT_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {filtersActive ? (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  <XIcon data-icon="inline-start" aria-hidden />
                  Clear filters
                </Button>
              ) : null}
            </div>
          </div>

          <p className="text-xs text-muted-foreground" aria-live="polite">
            Showing {visibleMembers.length} of {members.length} member{members.length === 1 ? "" : "s"}
            {filtersActive ? " matching these filters" : ""}
          </p>

          {withoutTwoFactor.length > 0 ? (
            <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/8 px-3 py-2 text-xs leading-relaxed text-warning">
              <ShieldAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <p>
                {withoutTwoFactor.length} member{withoutTwoFactor.length === 1 ? "" : "s"} without two-factor authentication:{" "}
                {withoutTwoFactor.map((member) => member.name).join(", ")}. ForgeIQ recommends two-factor for anyone who can approve fix
                PRs; they are flagged here but not blocked by policy.
              </p>
            </div>
          ) : null}

          {visibleMembers.length === 0 ? (
            <Empty className="rounded-lg border border-dashed py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersIcon aria-hidden />
                </EmptyMedia>
                <EmptyTitle>No members match these filters</EmptyTitle>
                <EmptyDescription>
                  {members.length} member{members.length === 1 ? "" : "s"} exist in this organization. Try a different name, email, or role.
                </EmptyDescription>
              </EmptyHeader>
              {filtersActive ? (
                <EmptyContent>
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          ) : (
            <div className="w-full overflow-x-auto rounded-lg border">
              <Table className="min-w-[780px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Member</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Two-factor</TableHead>
                    <TableHead className="hidden md:table-cell">Repository access</TableHead>
                    <TableHead className="hidden sm:table-cell">Last active</TableHead>
                    <TableHead className="w-10 text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleMembers.map((member) => {
                    const isOwner = member.role === "Owner";
                    return (
                      <TableRow key={member.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <Avatar className="size-7 shrink-0">
                              <AvatarFallback className="bg-primary/12 text-[10px] font-semibold text-primary">
                                {member.initials}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium">
                                {member.name}
                                {member.id === "mem-1" ? (
                                  <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">(you)</span>
                                ) : null}
                              </div>
                              <div className="truncate text-[11px] text-muted-foreground">{member.email}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <TeamRoleBadge role={member.role} />
                        </TableCell>
                        <TableCell>
                          {member.twoFactor ? (
                            <span className="inline-flex items-center gap-1 text-xs text-success">
                              <CircleCheckIcon className="size-3.5" aria-hidden /> Enabled
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-warning">
                              <CircleXIcon className="size-3.5" aria-hidden /> Not enabled
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{member.repositories}</TableCell>
                        <TableCell className="hidden sm:table-cell text-xs whitespace-nowrap text-muted-foreground">
                          <TimeAgo iso={member.lastActiveAt} />
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${member.name}`}
                                className="text-muted-foreground hover:text-foreground"
                              >
                                <MoreHorizontalIcon aria-hidden />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                              <DropdownMenuLabel>{member.name}</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {isOwner ? (
                                <DropdownMenuItem disabled>
                                  <ShieldAlertIcon aria-hidden />
                                  Owner role is managed in Organization settings
                                </DropdownMenuItem>
                              ) : (
                                <>
                                  <DropdownMenuItem onSelect={() => openRoleDialog(member)}>
                                    <UserCogIcon aria-hidden />
                                    Change role…
                                  </DropdownMenuItem>
                                  <DropdownMenuItem variant="destructive" onSelect={() => setRemoveTarget(member)}>
                                    <UserMinusIcon aria-hidden />
                                    Remove from organization…
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Role changes and removals in demo mode are held in this browser session only — nothing is saved, emailed, or written to the
            audit log. In production every change is attributed to the acting member.
          </p>
        </CardContent>
      </Card>

      <Dialog open={roleTarget !== null} onOpenChange={(open) => (open ? null : setRoleTarget(null))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change role for {roleTarget?.name}</DialogTitle>
            <DialogDescription>
              The new role takes effect immediately and changes which actions {roleTarget?.name} can approve, publish, or read.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="change-role-select" className="text-xs font-medium">
              New role
            </label>
            <Select value={nextRole} onValueChange={(value) => setNextRole(value as InvitableRole)}>
              <SelectTrigger id="change-role-select" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {INVITABLE_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {role}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <p className="text-xs leading-relaxed text-muted-foreground">{roleDescription(nextRole)}</p>
          </div>
          <div className="flex items-start gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <p>
              Demo mode — the change is shown for this browser session only. No audit event is written and the organization directory
              is not updated.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRoleTarget(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={roleTarget !== null && roleTarget.role === nextRole} onClick={confirmRoleChange}>
              Change role in demo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={removeTarget !== null} onOpenChange={(open) => (open ? null : setRemoveTarget(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget?.name} immediately loses access to {removeTarget?.repositories}. Approvals and publications already attributed
              to them stay in the audit history. This cannot be undone without a new invitation.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm">Cancel</AlertDialogCancel>
            <AlertDialogAction size="sm" variant="destructive" onClick={confirmRemove}>
              <UserMinusIcon data-icon="inline-start" aria-hidden />
              Remove in demo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={revokeTarget !== null} onOpenChange={(open) => (open ? null : setRevokeTarget(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke invitation for {revokeTarget?.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              The invitation link stops working immediately and {revokeTarget?.role.toLowerCase()} access is never granted. You can send a
              new invitation at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm">Cancel</AlertDialogCancel>
            <AlertDialogAction size="sm" variant="destructive" onClick={confirmRevoke}>
              Revoke in demo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
