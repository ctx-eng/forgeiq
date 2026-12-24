"use client";

import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheckIcon, CircleXIcon, MailPlusIcon, RotateCcwIcon, SaveIcon, ShieldCheckIcon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SectionHeading } from "@/components/shared/page";
import { TimeAgo } from "@/components/shared/display";
import { ToneBadge, type Tone } from "@/components/shared/badges";
import { formatNumber } from "@/lib/format";
import {
  inviteMemberSchema,
  organizationFormSchema,
  type InviteMemberValues,
  type OrganizationFormValues,
} from "@/lib/schemas";
import type { Organization, TeamMember } from "@/lib/forgeiq-api/types";

const REGIONS = [
  { value: "us-east-1", label: "US East (N. Virginia)" },
  { value: "us-west-2", label: "US West (Oregon)" },
  { value: "eu-west-1", label: "EU West (Ireland)" },
  { value: "ap-southeast-1", label: "Asia Pacific (Singapore)" },
] as const;

const ROLE_TONES: Record<TeamMember["role"], Tone> = {
  Owner: "primary",
  Admin: "info",
  Maintainer: "success",
  Member: "neutral",
  Auditor: "medium",
};

const ROLE_PERMISSIONS = [
  { role: "Owner", description: "Full control, including billing and organization deletion." },
  { role: "Admin", description: "Manage integrations, providers, policies, and team members." },
  { role: "Maintainer", description: "Approve and publish remediation fix PRs." },
  { role: "Member", description: "Trigger and read reviews, triage findings, request remediation." },
  { role: "Auditor", description: "Read-only access to findings, policies, and audit logs." },
];

function InviteMemberDialog() {
  const [open, setOpen] = React.useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UserPlusIcon data-icon="inline-start" aria-hidden />
          Invite member
        </Button>
      </DialogTrigger>
      {open ? <InviteMemberForm onDone={() => setOpen(false)} /> : null}
    </Dialog>
  );
}

function InviteMemberForm({ onDone }: { onDone: () => void }) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<InviteMemberValues>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { email: "", role: "Member" },
  });

  const onSubmit = (values: InviteMemberValues) => {
    toast.info("Invitation was not sent", {
      description: `The invite form validated locally for ${values.email} as ${values.role}. Demo mode has no backend to deliver invitations.`,
    });
    onDone();
  };

  return (
    <>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite a team member</DialogTitle>
          <DialogDescription>
            They receive an email invitation and appear here as pending until they accept. Roles can be changed later.
          </DialogDescription>
        </DialogHeader>
        <form id="invite-member-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <FieldGroup>
            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor="invite-email">Work email</FieldLabel>
              <Input
                id="invite-email"
                type="email"
                inputMode="email"
                autoComplete="off"
                placeholder="name@company.com"
                aria-invalid={!!errors.email}
                {...register("email")}
              />
              <FieldError errors={[errors.email]} />
            </Field>
            <Field data-invalid={!!errors.role}>
              <FieldLabel htmlFor="invite-role">Role</FieldLabel>
              <Controller
                control={control}
                name="role"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="invite-role" className="w-full" aria-invalid={!!errors.role}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {(["Admin", "Maintainer", "Member", "Auditor"] as const).map((role) => (
                          <SelectItem key={role} value={role}>
                            {role}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldDescription>{ROLE_PERMISSIONS.find((item) => item.role === "Member")?.description}</FieldDescription>
              <FieldError errors={[errors.role]} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="invite-member-form">
            <MailPlusIcon data-icon="inline-start" aria-hidden />
            Send invitation
          </Button>
        </DialogFooter>
      </DialogContent>
    </>
  );
}

export function OrganizationSettingsPanel({
  organization,
  members,
}: {
  organization: Organization;
  members: TeamMember[];
}) {
  const defaultValues: OrganizationFormValues = {
    name: organization.name,
    slug: organization.slug,
    billingEmail: organization.billingEmail,
    securityContact: organization.securityContact,
    region: (REGIONS.some((region) => region.value === organization.region)
      ? organization.region
      : "us-east-1") as OrganizationFormValues["region"],
    dataRetentionDays: organization.dataRetentionDays,
  };

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<OrganizationFormValues>({
    resolver: zodResolver(organizationFormSchema),
    defaultValues,
  });

  const onSubmit = (values: OrganizationFormValues) => {
    toast.info("Organization profile was not saved", {
      description: `Validated locally: ${values.name} (${values.slug}), ${values.region}, retention ${values.dataRetentionDays} days. Connect the ForgeIQ backend to persist changes.`,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Plan", value: organization.plan, hint: `Created ${new Date(organization.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}` },
          { label: "Members", value: formatNumber(members.length), hint: `${members.filter((member) => member.role === "Owner" || member.role === "Admin").length} admins and owners` },
          { label: "Repositories", value: formatNumber(organization.repositoryCount), hint: "Connected through the GitHub App" },
          { label: "Data retention", value: `${organization.dataRetentionDays} days`, hint: "Findings and audit records" },
        ].map((stat) => (
          <Card key={stat.label} className="gap-1 py-4">
            <CardHeader>
              <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className="text-xl font-semibold">{stat.value}</span>
              <span className="text-xs text-muted-foreground">{stat.hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader>
            <SectionHeading
              title="Organization profile"
              description="Identity, contacts, and data-handling region for this organization"
            />
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={!!errors.name}>
                    <FieldLabel htmlFor="org-name">Organization name</FieldLabel>
                    <Input id="org-name" autoComplete="organization" aria-invalid={!!errors.name} {...register("name")} />
                    <FieldError errors={[errors.name]} />
                  </Field>
                  <Field data-invalid={!!errors.slug}>
                    <FieldLabel htmlFor="org-slug">Slug</FieldLabel>
                    <Input
                      id="org-slug"
                      autoComplete="off"
                      spellCheck={false}
                      className="font-mono text-xs"
                      aria-invalid={!!errors.slug}
                      {...register("slug")}
                    />
                    <FieldDescription>Lowercase letters, numbers, and single hyphens. Used in URLs and audit exports.</FieldDescription>
                    <FieldError errors={[errors.slug]} />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={!!errors.billingEmail}>
                    <FieldLabel htmlFor="org-billing">Billing email</FieldLabel>
                    <Input
                      id="org-billing"
                      type="email"
                      inputMode="email"
                      aria-invalid={!!errors.billingEmail}
                      {...register("billingEmail")}
                    />
                    <FieldError errors={[errors.billingEmail]} />
                  </Field>
                  <Field data-invalid={!!errors.securityContact}>
                    <FieldLabel htmlFor="org-security">Security contact</FieldLabel>
                    <Input
                      id="org-security"
                      type="email"
                      inputMode="email"
                      aria-invalid={!!errors.securityContact}
                      {...register("securityContact")}
                    />
                    <FieldDescription>Receives critical malware and secret findings.</FieldDescription>
                    <FieldError errors={[errors.securityContact]} />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={!!errors.region}>
                    <FieldLabel htmlFor="org-region">Data processing region</FieldLabel>
                    <Controller
                      control={control}
                      name="region"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger id="org-region" className="w-full" aria-invalid={!!errors.region}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {REGIONS.map((region) => (
                                <SelectItem key={region.value} value={region.value}>
                                  {region.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      )}
                    />
                    <FieldDescription>Where finding records and review artifacts are stored.</FieldDescription>
                  </Field>
                  <Field data-invalid={!!errors.dataRetentionDays}>
                    <FieldLabel htmlFor="org-retention">Finding retention (days)</FieldLabel>
                    <Input
                      id="org-retention"
                      type="number"
                      inputMode="numeric"
                      min={7}
                      max={3650}
                      aria-invalid={!!errors.dataRetentionDays}
                      {...register("dataRetentionDays", { valueAsNumber: true })}
                    />
                    <FieldDescription>Between 7 and 3,650 days. Applies to new records.</FieldDescription>
                    <FieldError errors={[errors.dataRetentionDays]} />
                  </Field>
                </div>
              </FieldGroup>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <p className="text-[11px] text-muted-foreground">
                  Profile changes are recorded in the audit log with the acting member.
                </p>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => reset(defaultValues)}>
                    <RotateCcwIcon data-icon="inline-start" aria-hidden />
                    Reset
                  </Button>
                  <Button type="submit" size="sm">
                    <SaveIcon data-icon="inline-start" aria-hidden />
                    Save profile
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <SectionHeading
              title="Roles & permissions"
              description="What each organization role can do in ForgeIQ"
              action={<ShieldCheckIcon className="size-4 text-muted-foreground" aria-hidden />}
            />
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2.5">
              {ROLE_PERMISSIONS.map((item) => (
                <li key={item.role} className="flex items-start gap-2.5 rounded-lg border bg-background/60 px-2.5 py-2">
                  <span className="w-20 shrink-0">
                    <ToneBadge tone={ROLE_TONES[item.role as TeamMember["role"]]}>{item.role}</ToneBadge>
                  </span>
                  <span className="text-xs leading-relaxed text-muted-foreground">{item.description}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Team members"
            description="People with access to this organization and their review/remediation permissions"
            action={<InviteMemberDialog />}
          />
        </CardHeader>
        <CardContent>
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Two-factor</TableHead>
                  <TableHead>Repository access</TableHead>
                  <TableHead>Last active</TableHead>
                  <TableHead className="hidden lg:table-cell">Joined</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell>
                      <div className="text-sm font-medium">{member.name}</div>
                      <div className="text-[11px] text-muted-foreground">{member.email}</div>
                    </TableCell>
                    <TableCell>
                      <ToneBadge tone={ROLE_TONES[member.role]}>{member.role}</ToneBadge>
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
                    <TableCell className="text-xs text-muted-foreground">{member.repositories}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <TimeAgo iso={member.lastActiveAt} />
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">
                      <TimeAgo iso={member.joinedAt} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            ForgeIQ recommends two-factor authentication for every member who can approve fix PRs. Members without it
            are flagged here but are not blocked by policy.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
