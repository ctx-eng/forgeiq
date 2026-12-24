"use client";

import { Controller, useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LockIcon, PlusIcon, RotateCcwIcon, SaveIcon, ShieldAlertIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SectionHeading } from "@/components/shared/page";
import { ToneBadge } from "@/components/shared/badges";
import { securityPolicyFormSchema, type SecurityPolicyFormValues } from "@/lib/schemas";
import { SEVERITY_LABELS } from "@/lib/labels";
import type { SecurityPolicySettings, Severity } from "@/lib/forgeiq-api/types";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

const LOCKED_GUARDRAILS = [
  {
    title: "Human approval required",
    description: "Every remediation fix PR requires approval from a Maintainer or Admin before it can be published. Autonomous merge is not available.",
  },
  {
    title: "Malware findings always escalate",
    description: "Suspected malware is escalated to a human immediately and is never auto-remediated.",
  },
  {
    title: "Secrets are never patched",
    description: "For secret findings ForgeIQ recommends revocation and never commits a replacement secret into the repository.",
  },
  {
    title: "Stale patches are rejected",
    description: "A generated patch is discarded if the base commit changes before approval, and validation runs again.",
  },
];

export function SecurityPolicyForm({ policy }: { policy: SecurityPolicySettings }) {
  const defaultValues: SecurityPolicyFormValues = {
    gateSeverity: policy.gateSeverity,
    maxPatchFiles: policy.maxPatchFiles,
    maxPatchBytes: policy.maxPatchBytes,
    maxFindingsPerSweep: policy.maxFindingsPerSweep,
    maxSandboxRuns: policy.maxSandboxRuns,
    blockedPackages: policy.blockedPackages,
    retentionDays: policy.disclosure.retentionDays,
    storeProviderPayloads: policy.disclosure.storeProviderPayloads,
    requireHumanApproval: true,
  };

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<SecurityPolicyFormValues>({
    resolver: zodResolver(securityPolicyFormSchema),
    defaultValues,
  });

  const blocked = useFieldArray({ control, name: "blockedPackages" });
  const blockedErrors = errors.blockedPackages;

  const onSubmit = (values: SecurityPolicyFormValues) => {
    toast.info("Security policy was not saved", {
      description: `Validated locally: gate at ${values.gateSeverity}, patches limited to ${values.maxPatchFiles} files / ${values.maxPatchBytes.toLocaleString("en-US")} bytes, ${values.maxSandboxRuns} sandbox runs, retention ${values.retentionDays} days. Connect the ForgeIQ backend to persist changes.`,
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <Card className="border-primary/25 bg-primary/[0.04]">
        <CardHeader>
          <SectionHeading
            title="Non-negotiable guardrails"
            description="Hard-coded invariants enforced by the remediation worker; they are not configurable"
            action={
              <ToneBadge tone="primary" dot>
                Enforced
              </ToneBadge>
            }
          />
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 md:grid-cols-2">
            {LOCKED_GUARDRAILS.map((item) => (
              <li key={item.title} className="flex items-start gap-2.5 rounded-lg border bg-background/70 px-3 py-2.5">
                <LockIcon className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium">{item.title}</span>
                  <span className="text-[11px] leading-relaxed text-muted-foreground">{item.description}</span>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <SectionHeading
              title="Remediation gate"
              description="Severity threshold and hard limits applied before a fix PR can be generated"
            />
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field data-invalid={!!errors.gateSeverity}>
                <FieldLabel htmlFor="sec-gate-severity">Gate severity</FieldLabel>
                <Controller
                  control={control}
                  name="gateSeverity"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="sec-gate-severity" className="w-full sm:w-72" aria-invalid={!!errors.gateSeverity}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {SEVERITIES.map((severity) => (
                            <SelectItem key={severity} value={severity}>
                              {SEVERITY_LABELS[severity]} and above
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>
                  Findings at or above this severity block remediation publishing until they are fixed or explicitly
                  accepted by an authorized reviewer.
                </FieldDescription>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.maxPatchFiles}>
                  <FieldLabel htmlFor="sec-max-files">Max files per patch</FieldLabel>
                  <Input
                    id="sec-max-files"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100}
                    aria-invalid={!!errors.maxPatchFiles}
                    {...register("maxPatchFiles", { valueAsNumber: true })}
                  />
                  <FieldDescription>Between 1 and 100 changed files.</FieldDescription>
                  <FieldError errors={[errors.maxPatchFiles]} />
                </Field>
                <Field data-invalid={!!errors.maxPatchBytes}>
                  <FieldLabel htmlFor="sec-max-bytes">Max patch size (bytes)</FieldLabel>
                  <Input
                    id="sec-max-bytes"
                    type="number"
                    inputMode="numeric"
                    min={1024}
                    max={10485760}
                    step={1024}
                    aria-invalid={!!errors.maxPatchBytes}
                    {...register("maxPatchBytes", { valueAsNumber: true })}
                  />
                  <FieldDescription>Between 1,024 bytes (1 KB) and 10,485,760 bytes (10 MB).</FieldDescription>
                  <FieldError errors={[errors.maxPatchBytes]} />
                </Field>
              </div>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <SectionHeading
              title="Sweep limits & data handling"
              description="How much AI remediation may consume per sweep, and what is retained"
            />
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.maxFindingsPerSweep}>
                  <FieldLabel htmlFor="sec-max-findings">Max findings per sweep</FieldLabel>
                  <Input
                    id="sec-max-findings"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={200}
                    aria-invalid={!!errors.maxFindingsPerSweep}
                    {...register("maxFindingsPerSweep", { valueAsNumber: true })}
                  />
                  <FieldDescription>Between 1 and 200 findings.</FieldDescription>
                  <FieldError errors={[errors.maxFindingsPerSweep]} />
                </Field>
                <Field data-invalid={!!errors.maxSandboxRuns}>
                  <FieldLabel htmlFor="sec-max-sandbox">Max sandbox runs per sweep</FieldLabel>
                  <Input
                    id="sec-max-sandbox"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={50}
                    aria-invalid={!!errors.maxSandboxRuns}
                    {...register("maxSandboxRuns", { valueAsNumber: true })}
                  />
                  <FieldDescription>Between 0 and 50 validation runs.</FieldDescription>
                  <FieldError errors={[errors.maxSandboxRuns]} />
                </Field>
              </div>
              <Field data-invalid={!!errors.retentionDays}>
                <FieldLabel htmlFor="sec-retention">Sweep artifact retention (days)</FieldLabel>
                <Input
                  id="sec-retention"
                  type="number"
                  inputMode="numeric"
                  min={7}
                  max={3650}
                  aria-invalid={!!errors.retentionDays}
                  {...register("retentionDays", { valueAsNumber: true })}
                />
                <FieldDescription>
                  Sandbox logs, patches, and validation output are deleted after this period. 7 to 3,650 days.
                </FieldDescription>
                <FieldError errors={[errors.retentionDays]} />
              </Field>
              <Controller
                control={control}
                name="storeProviderPayloads"
                render={({ field }) => (
                  <Field orientation="horizontal" className="rounded-lg border bg-background/60 px-3 py-2.5">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <FieldLabel htmlFor="sec-store-payloads" className="cursor-pointer">
                        Store raw provider payloads
                      </FieldLabel>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Keep raw model responses with the review run for audit. Off by default: only normalized findings
                        and usage metadata are stored.
                      </p>
                    </div>
                    <Switch id="sec-store-payloads" checked={field.value} onCheckedChange={field.onChange} />
                  </Field>
                )}
              />
            </FieldGroup>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <SectionHeading
            title="Blocked packages"
            description="Packages that are blocked from remediation fixes: ForgeIQ escalates instead of proposing them"
            action={
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => blocked.append({ packageName: "", reason: "" })}
              >
                <PlusIcon data-icon="inline-start" aria-hidden />
                Add blocked package
              </Button>
            }
          />
        </CardHeader>
        <CardContent>
          {blocked.fields.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
              No blocked packages. Every package is eligible for remediation proposals.
            </p>
          ) : (
            <FieldGroup className="gap-3">
              {blocked.fields.map((field, index) => {
                const itemErrors = blockedErrors?.[index];
                return (
                  <div
                    key={field.id}
                    className="grid gap-3 rounded-lg border bg-background/60 p-3 sm:grid-cols-[14rem_1fr_auto] sm:items-end"
                  >
                    <Field data-invalid={!!itemErrors?.packageName}>
                      <FieldLabel htmlFor={`blocked-${index}-package`} className="text-xs font-normal text-muted-foreground">
                        Package
                      </FieldLabel>
                      <Input
                        id={`blocked-${index}-package`}
                        placeholder="e.g. event-stream"
                        autoComplete="off"
                        spellCheck={false}
                        className="font-mono text-xs"
                        aria-invalid={!!itemErrors?.packageName}
                        {...register(`blockedPackages.${index}.packageName` as const)}
                      />
                      <FieldError errors={[itemErrors?.packageName]} />
                    </Field>
                    <Field data-invalid={!!itemErrors?.reason}>
                      <FieldLabel htmlFor={`blocked-${index}-reason`} className="text-xs font-normal text-muted-foreground">
                        Reason
                      </FieldLabel>
                      <Input
                        id={`blocked-${index}-reason`}
                        placeholder="Why should remediation not propose this package?"
                        autoComplete="off"
                        aria-invalid={!!itemErrors?.reason}
                        {...register(`blockedPackages.${index}.reason` as const)}
                      />
                      <FieldError errors={[itemErrors?.reason]} />
                    </Field>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => blocked.remove(index)}
                      aria-label={`Remove blocked package ${field.packageName || index + 1}`}
                    >
                      <Trash2Icon aria-hidden />
                      Remove
                    </Button>
                  </div>
                );
              })}
            </FieldGroup>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <ShieldAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Blocked packages are distinct from review-policy forbidden dependencies: forbidden dependencies are reported
            as findings, while blocked packages stop remediation from ever proposing them.
          </p>
        </CardContent>
      </Card>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
        <p className="text-[11px] text-muted-foreground">
          Policy edited by authorized Admins only. Every change is versioned in the audit log.
        </p>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => reset(defaultValues)}>
            <RotateCcwIcon data-icon="inline-start" aria-hidden />
            Reset
          </Button>
          <Button type="submit" size="sm">
            <SaveIcon data-icon="inline-start" aria-hidden />
            Save security policy
          </Button>
        </div>
      </div>
    </form>
  );
}
