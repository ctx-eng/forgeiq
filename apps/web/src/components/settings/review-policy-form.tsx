"use client";

import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRightIcon, MessageSquareTextIcon, RotateCcwIcon, SaveIcon } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SectionHeading } from "@/components/shared/page";
import { ToneBadge } from "@/components/shared/badges";
import { reviewPolicyFormSchema, type ReviewPolicyFormValues } from "@/lib/schemas";
import { SEVERITY_LABELS, SPECIALIST_LABELS } from "@/lib/labels";
import type { ReviewPolicySettings, Severity, SpecialistId } from "@/lib/forgeiq-api/types";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
const SPECIALIST_IDS = Object.keys(SPECIALIST_LABELS) as SpecialistId[];

const TRIGGER_TOGGLES: {
  name: "securityReviewEnforced" | "autoReviewOnOpen" | "skipDraftPullRequests";
  label: string;
  description: string;
}[] = [
  {
    name: "securityReviewEnforced",
    label: "Security review is mandatory",
    description: "The security specialist always runs and cannot be deselected per repository or per pull request.",
  },
  {
    name: "autoReviewOnOpen",
    label: "Auto-review on pull request open",
    description: "Opened and synchronized pull requests are queued for review without clicking “Run review”.",
  },
  {
    name: "skipDraftPullRequests",
    label: "Skip draft pull requests",
    description: "Draft pull requests are reviewed only when marked ready for review or re-run manually.",
  },
];

export function ReviewPolicyForm({ policy }: { policy: ReviewPolicySettings }) {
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
    watch,
    formState: { errors },
  } = useForm<ReviewPolicyFormValues>({
    resolver: zodResolver(reviewPolicyFormSchema),
    defaultValues,
  });

  const instructionsLength = watch("reviewInstructions")?.length ?? 0;

  const onSubmit = (values: ReviewPolicyFormValues) => {
    toast.info("Review policy was not saved", {
      description: `Validated locally: minimum severity ${values.minimumSeverity}, ${values.requiredSpecialists.length} required specialists, comments at ${values.commentSeverityThreshold}+. Connect the ForgeIQ backend to persist policy changes.`,
    });
  };

  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <Card className="xl:col-span-3">
        <CardHeader>
          <SectionHeading title="Review triggers & specialists" description="When reviews run and which specialists are mandatory" />
        </CardHeader>
        <CardContent>
          <form id="review-policy-form" onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
            <FieldGroup>
              <FieldSet>
                <FieldLegend variant="label">Required specialists</FieldLegend>
                <FieldDescription>
                  These specialists run on every review. Additional specialists can be requested per pull request.
                </FieldDescription>
                <Controller
                  control={control}
                  name="requiredSpecialists"
                  render={({ field }) => (
                    <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Required specialists">
                      {SPECIALIST_IDS.map((specialist) => {
                        const checked = field.value.includes(specialist);
                        const locked = specialist === "security" && policy.securityReviewEnforced;
                        return (
                          <label
                            key={specialist}
                            htmlFor={`required-specialist-${specialist}`}
                            className="flex cursor-pointer items-center gap-2 rounded-lg border bg-background/60 px-2.5 py-2 text-sm font-normal transition-colors hover:bg-muted/50 has-data-disabled:cursor-not-allowed has-data-disabled:opacity-70"
                          >
                            <Checkbox
                              id={`required-specialist-${specialist}`}
                              checked={checked || locked}
                              disabled={locked}
                              onCheckedChange={(next) =>
                                field.onChange(next ? [...field.value, specialist] : field.value.filter((id) => id !== specialist))
                              }
                            />
                            <span>{SPECIALIST_LABELS[specialist]}</span>
                            {locked ? <span className="ml-auto text-[10px] text-muted-foreground">Enforced</span> : null}
                          </label>
                        );
                      })}
                    </div>
                  )}
                />
                <FieldError errors={[errors.requiredSpecialists]} />
              </FieldSet>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.minimumSeverity}>
                  <FieldLabel htmlFor="policy-min-severity">Minimum severity to report</FieldLabel>
                  <Controller
                    control={control}
                    name="minimumSeverity"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="policy-min-severity" className="w-full" aria-invalid={!!errors.minimumSeverity}>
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
                    )}
                  />
                  <FieldDescription>Findings below this severity are dropped before storage and comments.</FieldDescription>
                </Field>
                <Field data-invalid={!!errors.commentSeverityThreshold}>
                  <FieldLabel htmlFor="policy-comment-threshold">Inline comment threshold</FieldLabel>
                  <Controller
                    control={control}
                    name="commentSeverityThreshold"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger
                          id="policy-comment-threshold"
                          className="w-full"
                          aria-invalid={!!errors.commentSeverityThreshold}
                        >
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
                  <FieldDescription>Only findings at or above this severity are posted as PR review comments.</FieldDescription>
                </Field>
              </div>

              <div className="flex flex-col gap-2">
                {TRIGGER_TOGGLES.map((toggle) => (
                  <Controller
                    key={toggle.name}
                    control={control}
                    name={toggle.name}
                    render={({ field }) => (
                      <Field
                        orientation="horizontal"
                        className="items-start rounded-lg border bg-background/60 px-3 py-2.5 has-[:disabled]:opacity-70"
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <FieldLabel htmlFor={`policy-${toggle.name}`} className="cursor-pointer">
                            {toggle.label}
                          </FieldLabel>
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            {toggle.description}
                            {toggle.name === "securityReviewEnforced" && policy.securityReviewEnforced ? " Locked on." : ""}
                          </p>
                        </div>
                        <Switch
                          id={`policy-${toggle.name}`}
                          className="mt-0.5"
                          checked={
                            toggle.name === "securityReviewEnforced" && policy.securityReviewEnforced ? true : field.value
                          }
                          disabled={toggle.name === "securityReviewEnforced" && policy.securityReviewEnforced}
                          onCheckedChange={field.onChange}
                        />
                      </Field>
                    )}
                  />
                ))}
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4 xl:col-span-2">
        <Card className="flex flex-1 flex-col">
          <CardHeader>
            <SectionHeading
              title="Repository review instructions"
              description="Guidance injected into every reviewer prompt for this organization"
            />
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-2">
            <Field data-invalid={!!errors.reviewInstructions}>
              <FieldLabel htmlFor="policy-instructions" className="sr-only">
                Review instructions
              </FieldLabel>
              <Textarea
                id="policy-instructions"
                rows={11}
                maxLength={4000}
                aria-invalid={!!errors.reviewInstructions}
                aria-describedby="policy-instructions-help"
                className="min-h-56 font-mono text-xs leading-relaxed"
                {...register("reviewInstructions")}
              />
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span id="policy-instructions-help">Between 20 and 4,000 characters.</span>
                <span className={instructionsLength > 4000 ? "text-critical tabular-nums" : "tabular-nums"}>
                  {instructionsLength}/4000
                </span>
              </div>
              <FieldError errors={[errors.reviewInstructions]} />
            </Field>
            <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t pt-3">
              <Button type="button" variant="outline" size="sm" onClick={() => reset(defaultValues)}>
                <RotateCcwIcon data-icon="inline-start" aria-hidden />
                Reset
              </Button>
              <Button type="submit" size="sm" form="review-policy-form">
                <SaveIcon data-icon="inline-start" aria-hidden />
                Save review policy
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-3">
          <CardHeader>
            <SectionHeading title="Effective behaviour" description="What the saved policy currently enforces" />
          </CardHeader>
          <CardContent className="flex flex-col gap-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Security specialist</span>
              <ToneBadge tone={policy.securityReviewEnforced ? "success" : "neutral"} dot>
                {policy.securityReviewEnforced ? "Always required" : "Optional"}
              </ToneBadge>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Auto-review on open</span>
              <ToneBadge tone={policy.autoReviewOnOpen ? "success" : "neutral"} dot>
                {policy.autoReviewOnOpen ? "Enabled" : "Manual only"}
              </ToneBadge>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Draft pull requests</span>
              <ToneBadge tone={policy.skipDraftPullRequests ? "medium" : "neutral"}>
                {policy.skipDraftPullRequests ? "Skipped" : "Reviewed"}
              </ToneBadge>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <MessageSquareTextIcon className="size-3.5" aria-hidden />
                Inline comments
              </span>
              <span className="font-medium">At {SEVERITY_LABELS[policy.commentSeverityThreshold]} or higher</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Boundary policies</span>
              <span className="font-medium">
                {policy.forbiddenDependencies.length + policy.forbiddenFileImports.length} rules ·{" "}
                {policy.exemptions.length} exemption{policy.exemptions.length === 1 ? "" : "s"}
              </span>
            </div>
            <Button variant="ghost" size="xs" className="mt-1 self-start" asChild>
              <Link href="/app/settings/policies/review/boundaries">
                Manage dependency &amp; import boundaries
                <ArrowRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
