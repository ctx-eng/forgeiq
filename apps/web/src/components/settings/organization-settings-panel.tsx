"use client";

import Link from "next/link";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRightIcon, RotateCcwIcon, SaveIcon, ShieldCheckIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionHeading } from "@/components/shared/page";
import { formatNumber } from "@/lib/format";
import { organizationFormSchema, type OrganizationFormValues } from "@/lib/schemas";
import type { Organization, TeamMember } from "@/lib/forgeiq-api/types";
import { TEAM_ROLE_PERMISSIONS, TeamRoleBadge } from "./team-roles";

const REGIONS = [
  { value: "us-east-1", label: "US East (N. Virginia)" },
  { value: "us-west-2", label: "US West (Oregon)" },
  { value: "eu-west-1", label: "EU West (Ireland)" },
  { value: "ap-southeast-1", label: "Asia Pacific (Singapore)" },
] as const;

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

  const adminsAndOwners = members.filter((member) => member.role === "Owner" || member.role === "Admin").length;
  const missingTwoFactor = members.filter((member) => !member.twoFactor).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Plan", value: organization.plan, hint: `Created ${new Date(organization.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}` },
          { label: "Members", value: formatNumber(members.length), hint: `${adminsAndOwners} admins and owners` },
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
              {TEAM_ROLE_PERMISSIONS.map((item) => (
                <li key={item.role} className="flex items-start gap-2.5 rounded-lg border bg-background/60 px-2.5 py-2">
                  <span className="w-20 shrink-0">
                    <TeamRoleBadge role={item.role} />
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
            title="Team"
            description="Members, pending invitations, and two-factor enrollment live on the Team & members page"
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/app/settings/members">
                  <UsersIcon data-icon="inline-start" aria-hidden />
                  Manage team
                  <ArrowRightIcon data-icon="inline-end" aria-hidden />
                </Link>
              </Button>
            }
          />
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="font-medium text-foreground tabular-nums">{members.length}</span> members
          </span>
          <span>
            <span className="font-medium text-foreground tabular-nums">{adminsAndOwners}</span> admins and owners
          </span>
          <span className={missingTwoFactor > 0 ? "text-warning" : undefined}>
            <span className="font-medium tabular-nums">{missingTwoFactor}</span> without two-factor authentication
          </span>
        </CardContent>
      </Card>
    </div>
  );
}
