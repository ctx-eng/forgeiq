"use client";

import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CircleCheckIcon,
  InfoIcon,
  KeyRoundIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  SaveIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SectionHeading } from "@/components/shared/page";
import { ToneBadge } from "@/components/shared/badges";
import { aiRuntimeSchema, providerFormSchema, type AiRuntimeFormValues, type ProviderFormValues } from "@/lib/schemas";
import { SPECIALIST_LABELS } from "@/lib/labels";
import type { AiProviderConfig, AiProviderSettings, AiRuntimeConfig, ProviderKind, SpecialistId } from "@/lib/forgeiq-api/types";

const SPECIALIST_IDS = Object.keys(SPECIALIST_LABELS) as SpecialistId[];

const KIND_LABELS: Record<ProviderKind, string> = {
  openai: "OpenAI",
  "openai-compatible": "OpenAI-compatible",
  anthropic: "Anthropic",
  gemini: "Google Gemini",
};

const STATUS_COPY: Record<AiProviderConfig["status"], { label: string; tone: "success" | "neutral" | "critical" }> = {
  connected: { label: "Connected", tone: "success" },
  "not-configured": { label: "Not configured", tone: "neutral" },
  error: { label: "Error", tone: "critical" },
};

function ProviderForm({
  provider,
  onDone,
}: {
  provider?: AiProviderConfig;
  onDone: () => void;
}) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<ProviderFormValues>({
    resolver: zodResolver(providerFormSchema),
    defaultValues: {
      name: provider?.name ?? "",
      kind: provider?.kind ?? "openai",
      endpoint: provider?.endpoint ?? "https://api.openai.com/v1",
      model: provider?.selectedModel ?? "",
      apiKey: "",
      isDefault: provider?.isDefault ?? false,
      specialists: provider?.specialists ?? ["security"],
    },
  });

  const onSubmit = (values: ProviderFormValues) => {
    toast.info(provider ? "Provider changes were not saved" : "Provider was not added", {
      description: values.apiKey
        ? "The form validated locally and the API key was never transmitted or stored. Connect the ForgeIQ backend to save providers."
        : "The form validated locally, but no ForgeIQ backend is connected to persist provider settings.",
    });
    onDone();
  };

  return (
    <form id="provider-form" onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="provider-name">Display name</FieldLabel>
          <Input
            id="provider-name"
            placeholder="e.g. OpenAI production"
            autoComplete="off"
            aria-invalid={!!errors.name}
            {...register("name")}
          />
          <FieldError errors={[errors.name]} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={!!errors.kind}>
            <FieldLabel htmlFor="provider-kind">Provider kind</FieldLabel>
            <Controller
              control={control}
              name="kind"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="provider-kind" className="w-full" aria-invalid={!!errors.kind}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {(Object.keys(KIND_LABELS) as ProviderKind[]).map((kind) => (
                        <SelectItem key={kind} value={kind}>
                          {KIND_LABELS[kind]}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            />
            <FieldDescription>Determines request format and structured-output support.</FieldDescription>
          </Field>

          <Field data-invalid={!!errors.model}>
            <FieldLabel htmlFor="provider-model">Default model</FieldLabel>
            <Input
              id="provider-model"
              placeholder="gpt-5-mini or claude-sonnet-4-5"
              autoComplete="off"
              className="font-mono text-xs"
              aria-invalid={!!errors.model}
              {...register("model")}
            />
            <FieldError errors={[errors.model]} />
          </Field>
        </div>

        <Field data-invalid={!!errors.endpoint}>
          <FieldLabel htmlFor="provider-endpoint">Endpoint</FieldLabel>
          <Input
            id="provider-endpoint"
            type="url"
            inputMode="url"
            placeholder="https://api.openai.com/v1"
            autoComplete="off"
            spellCheck={false}
            className="font-mono text-xs"
            aria-invalid={!!errors.endpoint}
            {...register("endpoint")}
          />
          <FieldDescription>Must be an https:// URL. Requests are made server-side only.</FieldDescription>
          <FieldError errors={[errors.endpoint]} />
        </Field>

        <Field data-invalid={!!errors.apiKey}>
          <FieldLabel htmlFor="provider-api-key">API key</FieldLabel>
          <Input
            id="provider-api-key"
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            placeholder={provider?.apiKeyConfigured ? "Leave blank to keep the stored key" : "Paste a provider API key"}
            aria-invalid={!!errors.apiKey}
            {...register("apiKey")}
          />
          <FieldDescription>
            Write-only: submitted to the ForgeIQ backend and never returned to the browser or written to logs. In this
            demo the value stays in the form and is not transmitted anywhere.
          </FieldDescription>
          <FieldError errors={[errors.apiKey]} />
        </Field>

        <Controller
          control={control}
          name="isDefault"
          render={({ field }) => (
            <Field orientation="horizontal" className="rounded-lg border bg-background/60 p-3">
              <FieldLabel htmlFor="provider-default" className="cursor-pointer">
                Make this the default provider
              </FieldLabel>
              <Switch id="provider-default" checked={field.value} onCheckedChange={field.onChange} />
            </Field>
          )}
        />

        <FieldSet data-invalid={!!errors.specialists}>
          <FieldLegend variant="label">Assigned specialists</FieldLegend>
          <FieldDescription>
            Only selected specialists may route requests to this provider. Every specialist must have at least one
            provider.
          </FieldDescription>
          <Controller
            control={control}
            name="specialists"
            render={({ field }) => (
              <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Assigned specialists">
                {SPECIALIST_IDS.map((specialist) => {
                  const checked = field.value.includes(specialist);
                  return (
                    <label
                      key={specialist}
                      htmlFor={`provider-specialist-${specialist}`}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border bg-background/60 px-2.5 py-2 text-sm font-normal transition-colors hover:bg-muted/50"
                    >
                      <Checkbox
                        id={`provider-specialist-${specialist}`}
                        checked={checked}
                        onCheckedChange={(next) =>
                          field.onChange(next ? [...field.value, specialist] : field.value.filter((id) => id !== specialist))
                        }
                      />
                      {SPECIALIST_LABELS[specialist]}
                    </label>
                  );
                })}
              </div>
            )}
          />
          <FieldError errors={[errors.specialists]} />
        </FieldSet>
      </FieldGroup>
    </form>
  );
}

function ProviderDialog({ provider }: { provider?: AiProviderConfig }) {
  const [open, setOpen] = React.useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {provider ? (
          <Button variant="outline" size="xs">
            <PencilIcon data-icon="inline-start" aria-hidden />
            Edit configuration
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <PlusIcon data-icon="inline-start" aria-hidden />
            Add provider
          </Button>
        )}
      </DialogTrigger>
      {open ? (
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{provider ? `Edit ${provider.name}` : "Add an AI provider"}</DialogTitle>
            <DialogDescription>
              Provider endpoints, models, and API keys are stored server-side. Keys are write-only and never shown again
              after saving.
            </DialogDescription>
          </DialogHeader>
          <ProviderForm provider={provider} onDone={() => setOpen(false)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="provider-form">
              <SaveIcon data-icon="inline-start" aria-hidden />
              {provider ? "Save configuration" : "Add provider"}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function OptInCard({ initial }: { initial: boolean }) {
  const [enabled, setEnabled] = React.useState(initial);
  const changed = enabled !== initial;

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <SparklesIcon className="size-4" aria-hidden />
          </span>
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="ai-review-optin" className="text-sm font-medium">
                AI review opt-in
              </label>
              <ToneBadge tone={changed ? "high" : enabled ? "success" : "neutral"} dot>
                {changed ? "Unsaved (demo)" : enabled ? "Opt-in on" : "Opt-in off"}
              </ToneBadge>
            </div>
            <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Off by default. While off, no changed source excerpt is ever sent to a model provider; deterministic
              review rules and security-alert sync still run. When enabled, only changed files within the configured AI
              input budget are sent to the providers assigned to each specialist.
            </p>
          </div>
        </div>
        <Switch
          id="ai-review-optin"
          checked={enabled}
          onCheckedChange={(next) => {
            setEnabled(next);
            toast.info("Demo mode: opt-in toggle not saved", {
              description: next
                ? "Connecting the ForgeIQ backend is required before AI review can be enabled for real review runs."
                : "No backend was updated. AI review remains off in stored settings.",
            });
          }}
          aria-label="Allow AI review to send changed source to configured providers"
        />
      </CardContent>
    </Card>
  );
}

function RuntimeForm({ runtime }: { runtime: AiRuntimeConfig }) {
  const defaultValues: AiRuntimeFormValues = {
    maxModelCalls: runtime.maxModelCalls,
    requestTimeoutMs: runtime.requestTimeoutMs,
    maxRetries: runtime.maxRetries,
    maxOutputTokens: runtime.maxOutputTokens,
    maxInputTokens: runtime.maxInputTokens,
    structuredOutput: runtime.structuredOutput,
  };

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<AiRuntimeFormValues>({
    resolver: zodResolver(aiRuntimeSchema),
    defaultValues,
  });

  const onSubmit = (values: AiRuntimeFormValues) => {
    toast.info("Runtime guardrails were not saved", {
      description: `Validated locally: ${values.maxModelCalls} model calls per review, ${values.requestTimeoutMs} ms timeout, ${values.maxRetries} retries, ${values.maxOutputTokens} output tokens. Connect the ForgeIQ backend to persist them.`,
    });
  };

  return (
    <Card>
      <CardHeader>
        <SectionHeading
          title="Runtime guardrails"
          description="Hard limits the worker enforces on every AI specialist call"
          action={
            <ToneBadge tone={runtime.pricingConfigured ? "success" : "neutral"}>
              {runtime.pricingConfigured ? "Token pricing configured" : "Token pricing not configured"}
            </ToneBadge>
          }
        />
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.maxModelCalls}>
                <FieldLabel htmlFor="runtime-max-calls">Max model calls per review</FieldLabel>
                <Input
                  id="runtime-max-calls"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  aria-invalid={!!errors.maxModelCalls}
                  {...register("maxModelCalls", { valueAsNumber: true })}
                />
                <FieldError errors={[errors.maxModelCalls]} />
              </Field>
              <Field data-invalid={!!errors.requestTimeoutMs}>
                <FieldLabel htmlFor="runtime-timeout">Request timeout (ms)</FieldLabel>
                <Input
                  id="runtime-timeout"
                  type="number"
                  inputMode="numeric"
                  min={5000}
                  max={600000}
                  step={1000}
                  aria-invalid={!!errors.requestTimeoutMs}
                  {...register("requestTimeoutMs", { valueAsNumber: true })}
                />
                <FieldError errors={[errors.requestTimeoutMs]} />
              </Field>
              <Field data-invalid={!!errors.maxRetries}>
                <FieldLabel htmlFor="runtime-retries">Max retries</FieldLabel>
                <Input
                  id="runtime-retries"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={5}
                  aria-invalid={!!errors.maxRetries}
                  {...register("maxRetries", { valueAsNumber: true })}
                />
                <FieldError errors={[errors.maxRetries]} />
              </Field>
              <Field data-invalid={!!errors.maxOutputTokens}>
                <FieldLabel htmlFor="runtime-output">Max output tokens</FieldLabel>
                <Input
                  id="runtime-output"
                  type="number"
                  inputMode="numeric"
                  min={256}
                  max={64000}
                  step={256}
                  aria-invalid={!!errors.maxOutputTokens}
                  {...register("maxOutputTokens", { valueAsNumber: true })}
                />
                <FieldError errors={[errors.maxOutputTokens]} />
              </Field>
            </div>
            <Field data-invalid={!!errors.maxInputTokens}>
              <FieldLabel htmlFor="runtime-input">AI input budget (tokens per review)</FieldLabel>
              <Input
                id="runtime-input"
                type="number"
                inputMode="numeric"
                min={1000}
                max={1000000}
                step={1000}
                aria-invalid={!!errors.maxInputTokens}
                {...register("maxInputTokens", { valueAsNumber: true })}
              />
              <FieldDescription>Changed files are prioritized and truncated to stay within this budget.</FieldDescription>
              <FieldError errors={[errors.maxInputTokens]} />
            </Field>
            <Controller
              control={control}
              name="structuredOutput"
              render={({ field }) => (
                <Field orientation="horizontal" className="rounded-lg border bg-background/60 p-3">
                  <FieldLabel htmlFor="runtime-structured" className="cursor-pointer">
                    Require structured output
                  </FieldLabel>
                  <Switch id="runtime-structured" checked={field.value} onCheckedChange={field.onChange} />
                </Field>
              )}
            />
          </FieldGroup>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <p className="text-[11px] text-muted-foreground">
              Last updated {runtime.pricingConfigured ? "with pricing" : "without token pricing"} · estimates hidden until
              pricing is configured for every provider.
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => reset(defaultValues)}>
                <RotateCcwIcon data-icon="inline-start" aria-hidden />
                Reset
              </Button>
              <Button type="submit" size="sm">
                <SaveIcon data-icon="inline-start" aria-hidden />
                Save guardrails
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function AiProvidersPanel({ settings }: { settings: AiProviderSettings }) {
  return (
    <div className="flex flex-col gap-5">
      <OptInCard initial={settings.runtime.aiReviewOptIn} />

      <div className="flex flex-wrap items-end justify-between gap-2">
        <SectionHeading
          title="Model providers"
          description="Endpoints used by review specialists. API keys are write-only and resolved on the server."
        />
        <ProviderDialog />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {settings.providers.map((provider) => {
          const status = STATUS_COPY[provider.status];
          return (
            <Card key={provider.id} className="gap-4">
              <CardHeader>
                <div className="flex w-full flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{provider.name}</h3>
                      <ToneBadge tone="neutral">{KIND_LABELS[provider.kind]}</ToneBadge>
                      {provider.isDefault ? (
                        <ToneBadge tone="primary" dot>
                          Default
                        </ToneBadge>
                      ) : null}
                    </div>
                    <span className="truncate font-mono text-[11px] text-muted-foreground" title={provider.endpoint}>
                      {provider.endpoint}
                    </span>
                  </div>
                  <ToneBadge tone={status.tone} dot>
                    {status.label}
                  </ToneBadge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Selected model</dt>
                    <dd className="mt-0.5 truncate font-mono text-[11px] font-medium" title={provider.selectedModel}>
                      {provider.selectedModel}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">API key</dt>
                    <dd className="mt-0.5 flex items-center gap-1.5">
                      {provider.apiKeyConfigured ? (
                        <>
                          <CircleCheckIcon className="size-3.5 text-success" aria-hidden />
                          <span className="font-mono text-[11px]">{provider.keyHint ?? "configured"}</span>
                        </>
                      ) : (
                        <>
                          <KeyRoundIcon className="size-3.5 text-muted-foreground" aria-hidden />
                          <span className="text-muted-foreground">Not configured</span>
                        </>
                      )}
                    </dd>
                  </div>
                </dl>

                {provider.models.length > 1 ? (
                  <div>
                    <div className="mb-1.5 text-[11px] text-muted-foreground">Available models</div>
                    <div className="flex flex-wrap gap-1.5">
                      {provider.models.map((model) => (
                        <span
                          key={model}
                          className={
                            model === provider.selectedModel
                              ? "rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                              : "rounded-md border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                          }
                        >
                          {model}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div>
                  <div className="mb-1.5 text-[11px] text-muted-foreground">Assigned specialists</div>
                  <div className="flex flex-wrap gap-1.5">
                    {provider.specialists.map((specialist) => (
                      <span key={specialist} className="rounded-md border bg-background px-1.5 py-0.5 text-[11px]">
                        {SPECIALIST_LABELS[specialist]}
                      </span>
                    ))}
                  </div>
                </div>

                {provider.error ? (
                  <p className="rounded-lg border border-critical/30 bg-critical/8 px-2.5 py-2 text-[11px] leading-relaxed text-critical">
                    {provider.error}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <ProviderDialog provider={provider} />
                  {provider.isDefault ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <StarIcon className="size-3" aria-hidden />
                      Default for unassigned specialists
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        toast.info("Demo mode: default provider not changed", {
                          description: `Making ${provider.name} the default would persist server-side via the ForgeIQ backend.`,
                        })
                      }
                    >
                      <StarIcon data-icon="inline-start" aria-hidden />
                      Set as default
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <RuntimeForm runtime={settings.runtime} />
        </div>

        <Card className="xl:col-span-2">
          <CardHeader>
            <SectionHeading title="Specialist routing" description="Which provider and model handles each specialist" />
          </CardHeader>
          <CardContent>
            <div className="w-full overflow-x-auto">
              <Table className="min-w-[360px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Specialist</TableHead>
                    <TableHead>Provider</TableHead>
                    <TableHead>Model</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {settings.specialistRouting.map((route) => (
                    <TableRow key={route.specialist}>
                      <TableCell className="text-xs font-medium">{SPECIALIST_LABELS[route.specialist]}</TableCell>
                      <TableCell className="text-xs">{route.providerId}</TableCell>
                      <TableCell className="max-w-[10rem] truncate font-mono text-[11px] text-muted-foreground" title={route.model}>
                        {route.model}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
              <ShieldCheckIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Provider credentials are resolved server-side from deployment secrets on every request. They are never sent
              to the browser, included in review output, or stored in the database.
            </p>
          </CardContent>
        </Card>
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
        <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Settings shown here are a typed snapshot of the AI provider configuration. This demo has no ForgeIQ backend
        connected, so edits are validated in the form and never persisted, and no API key leaves the browser.
      </p>
    </div>
  );
}
