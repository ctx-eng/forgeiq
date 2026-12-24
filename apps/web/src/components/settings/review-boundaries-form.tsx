"use client";

import { Controller, useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, RotateCcwIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SectionHeading } from "@/components/shared/page";
import { ToneBadge } from "@/components/shared/badges";
import { reviewPolicyFormSchema, type ReviewPolicyFormValues } from "@/lib/schemas";
import { SEVERITY_LABELS } from "@/lib/labels";
import { formatDate } from "@/lib/format";
import type { ReviewPolicySettings, Severity } from "@/lib/forgeiq-api/types";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `rule-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function SeveritySelect({
  value,
  onChange,
  id,
  invalid,
}: {
  value: Severity;
  onChange: (next: Severity) => void;
  id: string;
  invalid?: boolean;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as Severity)}>
      <SelectTrigger id={id} className="w-full sm:w-36" aria-invalid={invalid}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {SEVERITIES.map((severity) => (
            <SelectItem key={severity} value={severity}>
              {SEVERITY_LABELS[severity]}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function ReviewBoundariesForm({ policy }: { policy: ReviewPolicySettings }) {
  const defaultValues: ReviewPolicyFormValues = {
    minimumSeverity: policy.minimumSeverity,
    requiredSpecialists: policy.requiredSpecialists,
    securityReviewEnforced: policy.securityReviewEnforced,
    autoReviewOnOpen: policy.autoReviewOnOpen,
    skipDraftPullRequests: policy.skipDraftPullRequests,
    commentSeverityThreshold: policy.commentSeverityThreshold,
    forbiddenDependencies: policy.forbiddenDependencies,
    forbiddenFileImports: policy.forbiddenFileImports,
    dependencyCyclePolicy: policy.dependencyCyclePolicy,
    exemptions: policy.exemptions,
    reviewInstructions: policy.reviewInstructions,
  };

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<ReviewPolicyFormValues>({
    resolver: zodResolver(reviewPolicyFormSchema),
    defaultValues,
  });

  const dependencies = useFieldArray({ control, name: "forbiddenDependencies" });
  const imports = useFieldArray({ control, name: "forbiddenFileImports" });

  const onSubmit = (values: ReviewPolicyFormValues) => {
    toast.info("Boundary rules were not saved", {
      description: `Validated locally: ${values.forbiddenDependencies.length} forbidden dependencies, ${values.forbiddenFileImports.length} forbidden imports, cycles ${values.dependencyCyclePolicy.enabled ? `enforced at ${values.dependencyCyclePolicy.scope} level` : "not enforced"}. Connect the ForgeIQ backend to persist policy changes.`,
    });
  };

  const dependencyErrors = errors.forbiddenDependencies;
  const importErrors = errors.forbiddenFileImports;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <SectionHeading
              title="Forbidden dependencies"
              description="Packages that must never be introduced by a pull request"
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => dependencies.append({ id: newId(), package: "", reason: "", severity: "high" })}
                >
                  <PlusIcon data-icon="inline-start" aria-hidden />
                  Add package
                </Button>
              }
            />
          </CardHeader>
          <CardContent>
            {dependencies.fields.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                No forbidden dependencies. Add a package to block it from every pull request.
              </p>
            ) : (
              <FieldGroup className="gap-3">
                {dependencies.fields.map((field, index) => {
                  const itemErrors = dependencyErrors?.[index];
                  return (
                    <div key={field.id} className="flex flex-col gap-2.5 rounded-lg border bg-background/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">Rule {index + 1}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => dependencies.remove(index)}
                          aria-label={`Remove forbidden dependency ${field.package || index + 1}`}
                        >
                          <Trash2Icon aria-hidden />
                          Remove
                        </Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                        <Field data-invalid={!!itemErrors?.package}>
                          <FieldLabel htmlFor={`dep-${index}-package`} className="text-xs font-normal text-muted-foreground">
                            Package
                          </FieldLabel>
                          <Input
                            id={`dep-${index}-package`}
                            placeholder="e.g. request"
                            autoComplete="off"
                            spellCheck={false}
                            className="font-mono text-xs"
                            aria-invalid={!!itemErrors?.package}
                            {...register(`forbiddenDependencies.${index}.package` as const)}
                          />
                          <FieldError errors={[itemErrors?.package]} />
                        </Field>
                        <Field data-invalid={!!itemErrors?.severity}>
                          <FieldLabel htmlFor={`dep-${index}-severity`} className="text-xs font-normal text-muted-foreground">
                            Severity
                          </FieldLabel>
                          <Controller
                            control={control}
                            name={`forbiddenDependencies.${index}.severity` as const}
                            render={({ field: selectField }) => (
                              <SeveritySelect
                                id={`dep-${index}-severity`}
                                value={selectField.value}
                                onChange={selectField.onChange}
                                invalid={!!itemErrors?.severity}
                              />
                            )}
                          />
                        </Field>
                      </div>
                      <Field data-invalid={!!itemErrors?.reason}>
                        <FieldLabel htmlFor={`dep-${index}-reason`} className="text-xs font-normal text-muted-foreground">
                          Reason shown to reviewers
                        </FieldLabel>
                        <Input
                          id={`dep-${index}-reason`}
                          placeholder="Why is this package disallowed?"
                          autoComplete="off"
                          aria-invalid={!!itemErrors?.reason}
                          {...register(`forbiddenDependencies.${index}.reason` as const)}
                        />
                        <FieldError errors={[itemErrors?.reason]} />
                      </Field>
                    </div>
                  );
                })}
              </FieldGroup>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <SectionHeading
              title="Forbidden imports"
              description="Import paths that must not cross module or layer boundaries"
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => imports.append({ id: newId(), from: "", to: "", reason: "", severity: "medium" })}
                >
                  <PlusIcon data-icon="inline-start" aria-hidden />
                  Add import rule
                </Button>
              }
            />
          </CardHeader>
          <CardContent>
            {imports.fields.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                No forbidden import rules. Add a source glob and target to block boundary-crossing imports.
              </p>
            ) : (
              <FieldGroup className="gap-3">
                {imports.fields.map((field, index) => {
                  const itemErrors = importErrors?.[index];
                  return (
                    <div key={field.id} className="flex flex-col gap-2.5 rounded-lg border bg-background/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">Rule {index + 1}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => imports.remove(index)}
                          aria-label={`Remove forbidden import rule ${index + 1}`}
                        >
                          <Trash2Icon aria-hidden />
                          Remove
                        </Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field data-invalid={!!itemErrors?.from}>
                          <FieldLabel htmlFor={`imp-${index}-from`} className="text-xs font-normal text-muted-foreground">
                            From glob
                          </FieldLabel>
                          <Input
                            id={`imp-${index}-from`}
                            placeholder="apps/web/**"
                            autoComplete="off"
                            spellCheck={false}
                            className="font-mono text-xs"
                            aria-invalid={!!itemErrors?.from}
                            {...register(`forbiddenFileImports.${index}.from` as const)}
                          />
                          <FieldError errors={[itemErrors?.from]} />
                        </Field>
                        <Field data-invalid={!!itemErrors?.to}>
                          <FieldLabel htmlFor={`imp-${index}-to`} className="text-xs font-normal text-muted-foreground">
                            Must not import
                          </FieldLabel>
                          <Input
                            id={`imp-${index}-to`}
                            placeholder="@forgeiq/worker/**"
                            autoComplete="off"
                            spellCheck={false}
                            className="font-mono text-xs"
                            aria-invalid={!!itemErrors?.to}
                            {...register(`forbiddenFileImports.${index}.to` as const)}
                          />
                          <FieldError errors={[itemErrors?.to]} />
                        </Field>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                        <Field data-invalid={!!itemErrors?.reason}>
                          <FieldLabel htmlFor={`imp-${index}-reason`} className="text-xs font-normal text-muted-foreground">
                            Reason shown to reviewers
                          </FieldLabel>
                          <Input
                            id={`imp-${index}-reason`}
                            placeholder="Why is this import disallowed?"
                            autoComplete="off"
                            aria-invalid={!!itemErrors?.reason}
                            {...register(`forbiddenFileImports.${index}.reason` as const)}
                          />
                          <FieldError errors={[itemErrors?.reason]} />
                        </Field>
                        <Field data-invalid={!!itemErrors?.severity}>
                          <FieldLabel htmlFor={`imp-${index}-severity`} className="text-xs font-normal text-muted-foreground">
                            Severity
                          </FieldLabel>
                          <Controller
                            control={control}
                            name={`forbiddenFileImports.${index}.severity` as const}
                            render={({ field: selectField }) => (
                              <SeveritySelect
                                id={`imp-${index}-severity`}
                                value={selectField.value}
                                onChange={selectField.onChange}
                                invalid={!!itemErrors?.severity}
                              />
                            )}
                          />
                        </Field>
                      </div>
                    </div>
                  );
                })}
              </FieldGroup>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <SectionHeading title="Dependency cycles" description="Circular dependencies across packages or files" />
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Controller
              control={control}
              name="dependencyCyclePolicy.enabled"
              render={({ field }) => (
                <Field orientation="horizontal" className="rounded-lg border bg-background/60 px-3 py-2.5">
                  <FieldLabel htmlFor="cycle-enabled" className="cursor-pointer">
                    Enforce cycle policy
                  </FieldLabel>
                  <Switch id="cycle-enabled" checked={field.value} onCheckedChange={field.onChange} />
                </Field>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.dependencyCyclePolicy?.scope}>
                <FieldLabel htmlFor="cycle-scope">Scope</FieldLabel>
                <Controller
                  control={control}
                  name="dependencyCyclePolicy.scope"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="cycle-scope" className="w-full" aria-invalid={!!errors.dependencyCyclePolicy?.scope}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="packages">Packages</SelectItem>
                          <SelectItem value="files">Files</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>
                  {errors.dependencyCyclePolicy?.scope ? null : "Packages tracks workspace package graphs; files tracks module imports."}
                </FieldDescription>
              </Field>
              <Field data-invalid={!!errors.dependencyCyclePolicy?.severity}>
                <FieldLabel htmlFor="cycle-severity">Severity</FieldLabel>
                <Controller
                  control={control}
                  name="dependencyCyclePolicy.severity"
                  render={({ field }) => (
                    <SeveritySelect
                      id="cycle-severity"
                      value={field.value}
                      onChange={field.onChange}
                      invalid={!!errors.dependencyCyclePolicy?.severity}
                    />
                  )}
                />
                <FieldDescription>Applied to findings produced when a new cycle is detected.</FieldDescription>
              </Field>
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader>
            <SectionHeading
              title="Approved exemptions"
              description="Time-boxed exemptions granted through the approval flow"
              action={
                <ToneBadge tone="neutral">
                  {policy.exemptions.length} exemption{policy.exemptions.length === 1 ? "" : "s"}
                </ToneBadge>
              }
            />
          </CardHeader>
          <CardContent>
            {policy.exemptions.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                No exemptions. Documents matching a boundary rule are always flagged.
              </p>
            ) : (
              <div className="w-full overflow-x-auto">
                <Table className="min-w-[520px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Scope</TableHead>
                      <TableHead>Approved by</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Expires</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {policy.exemptions.map((exemption) => (
                      <TableRow key={exemption.id}>
                        <TableCell className="font-mono text-[11px]">{exemption.scope}</TableCell>
                        <TableCell className="text-xs">{exemption.actor}</TableCell>
                        <TableCell className="max-w-[16rem] text-xs text-muted-foreground">{exemption.reason}</TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {exemption.expiresAt ? formatDate(exemption.expiresAt) : "No expiry"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Exemptions are granted and revoked through the approval flow, not edited here, so every change carries a
              named approver and an expiry. Expired exemptions no longer suppress findings.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
        <p className="text-[11px] text-muted-foreground">
          Changes apply to new reviews only. Existing findings are re-evaluated on the next review run.
        </p>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => reset(defaultValues)}>
            <RotateCcwIcon data-icon="inline-start" aria-hidden />
            Reset
          </Button>
          <Button type="submit" size="sm">
            <SaveIcon data-icon="inline-start" aria-hidden />
            Save boundary rules
          </Button>
        </div>
      </div>
    </form>
  );
}
