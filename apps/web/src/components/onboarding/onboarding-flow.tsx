"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CircleAlertIcon,
  FolderTreeIcon,
  KeyRoundIcon,
  RocketIcon,
  ShieldCheckIcon,
  SparklesIcon,
  WrenchIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { GitHubMark, ForgeMark } from "@/components/shell/logo";
import { ToneBadge } from "@/components/shared/badges";
import type {
  GitHubIntegrationStatus,
  OnboardingOptions,
  ReviewPolicySettings,
  Severity,
  SpecialistId,
} from "@/lib/forgeiq-api/types";
import { onboardingDisclosureSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "welcome", title: "Welcome to ForgeIQ", short: "Welcome" },
  { id: "github", title: "Connect GitHub organization", short: "GitHub" },
  { id: "repositories", title: "Choose repositories", short: "Repositories" },
  { id: "automation", title: "Configure review automation", short: "Automation" },
  { id: "ai", title: "Configure AI provider", short: "AI provider" },
  { id: "disclosure", title: "Security & source-code disclosure", short: "Disclosure" },
  { id: "complete", title: "Complete setup", short: "Complete" },
] as const;

const SPECIALIST_OPTIONS: { id: SpecialistId; label: string; detail: string }[] = [
  { id: "security", label: "Security", detail: "Secrets, injection, unsafe data flows, authorization gaps." },
  { id: "correctness", label: "Correctness", detail: "Logic errors, edge cases, contract mismatches." },
  { id: "reliability", label: "Reliability", detail: "Retries, timeouts, resource limits, failure handling." },
  { id: "performance", label: "Performance", detail: "Hot paths, allocation, I/O, token efficiency." },
  { id: "testing", label: "Testing", detail: "Coverage of changed lines and regression risk." },
];

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

interface AutomationState {
  autoReviewOnOpen: boolean;
  skipDraftPullRequests: boolean;
  securityReviewEnforced: boolean;
  requiredSpecialists: SpecialistId[];
  commentSeverityThreshold: Severity;
}

interface DisclosureState {
  sourceCodeDisclosure: boolean;
  remediationApproval: boolean;
  retentionPolicy: boolean;
}

export function OnboardingFlow({
  options,
  github,
  defaultPolicy,
}: {
  options: OnboardingOptions;
  github: GitHubIntegrationStatus;
  defaultPolicy: ReviewPolicySettings;
}) {
  const [step, setStep] = React.useState(0);
  const [githubAcknowledged, setGithubAcknowledged] = React.useState(false);
  const [githubDialogOpen, setGithubDialogOpen] = React.useState(false);
  const [selectedRepos, setSelectedRepos] = React.useState<string[]>(
    options.repositories.filter((repo) => repo.analysisLanguages.length > 0).map((repo) => repo.id)
  );
  const [automation, setAutomation] = React.useState<AutomationState>({
    autoReviewOnOpen: defaultPolicy.autoReviewOnOpen,
    skipDraftPullRequests: defaultPolicy.skipDraftPullRequests,
    securityReviewEnforced: defaultPolicy.securityReviewEnforced,
    requiredSpecialists: defaultPolicy.requiredSpecialists,
    commentSeverityThreshold: defaultPolicy.commentSeverityThreshold,
  });
  const [aiChoice, setAiChoice] = React.useState("none");
  const [aiOptIn, setAiOptIn] = React.useState(false);
  const [aiError, setAiError] = React.useState<string | null>(null);
  const [disclosure, setDisclosure] = React.useState<DisclosureState>({
    sourceCodeDisclosure: false,
    remediationApproval: false,
    retentionPolicy: false,
  });
  const [disclosureErrors, setDisclosureErrors] = React.useState<string[]>([]);

  const current = STEPS[step] ?? STEPS[0];
  const progress = Math.round(((step + 1) / STEPS.length) * 100);
  const isLast = step === STEPS.length - 1;

  const canContinue = (() => {
    if (current.id === "github") return githubAcknowledged;
    if (current.id === "repositories") return selectedRepos.length > 0;
    if (current.id === "automation") return automation.requiredSpecialists.length > 0;
    if (current.id === "ai") return aiChoice === "none" || aiOptIn;
    return true;
  })();

  const goNext = () => {
    if (current.id === "ai" && aiChoice !== "none" && !aiOptIn) {
      setAiError("Enable AI review opt-in to use a provider, or choose “Not now”.");
      return;
    }
    if (current.id === "disclosure") {
      const result = onboardingDisclosureSchema.safeParse(disclosure);
      if (!result.success) {
        setDisclosureErrors(result.error.issues.map((issue) => issue.message));
        return;
      }
      setDisclosureErrors([]);
    }
    setStep((prev) => Math.min(STEPS.length - 1, prev + 1));
  };

  const goBack = () => setStep((prev) => Math.max(0, prev - 1));

  const toggleRepo = (id: string, checked: boolean) => {
    setSelectedRepos((prev) => (checked ? [...new Set([...prev, id])] : prev.filter((repoId) => repoId !== id)));
  };

  const toggleSpecialist = (id: SpecialistId, checked: boolean) => {
    setAutomation((prev) => ({
      ...prev,
      requiredSpecialists: checked
        ? [...new Set([...prev.requiredSpecialists, id])]
        : prev.requiredSpecialists.filter((specialist) => specialist !== id),
    }));
  };

  const selectedProvider = options.providers.find((provider) => provider.id === aiChoice) ?? null;
  const selectedRepoNames = options.repositories.filter((repo) => selectedRepos.includes(repo.id)).map((repo) => repo.fullName);

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="flex h-14 items-center justify-between border-b px-4 md:px-6">
        <Link href="/app" className="flex items-center gap-2.5" aria-label="ForgeIQ home">
          <ForgeMark />
          <span className="text-sm font-semibold tracking-tight">ForgeIQ</span>
        </Link>
        <div className="flex items-center gap-3">
          <ToneBadge tone="medium" dot>
            Demo setup
          </ToneBadge>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/app">Go to dashboard</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 md:px-6 md:py-10">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground md:hidden">
            <span>
              Step {step + 1} of {STEPS.length} · {current.short}
            </span>
            <span className="tabular-nums">{progress}%</span>
          </div>
          <Progress value={progress} className="h-1.5 md:hidden" aria-label="Setup progress" />
        </div>

        <Card className="gap-0 overflow-hidden py-0">
          <div className="grid md:grid-cols-[250px_minmax(0,1fr)]">
            <aside className="hidden flex-col gap-1 border-r bg-muted/30 p-4 md:flex">
              <p className="px-2 pb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Setup checklist</p>
              <ol className="flex flex-col gap-0.5">
                {STEPS.map((item, index) => {
                  const state = index < step ? "done" : index === step ? "current" : "upcoming";
                  return (
                    <li
                      key={item.id}
                      aria-current={state === "current" ? "step" : undefined}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg px-2 py-2 text-sm",
                        state === "current" ? "bg-background shadow-sm ring-1 ring-border" : "text-muted-foreground"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ring-1",
                          state === "done" && "bg-success text-success-foreground ring-success",
                          state === "current" && "bg-primary text-primary-foreground ring-primary",
                          state === "upcoming" && "bg-background text-muted-foreground ring-border"
                        )}
                      >
                        {state === "done" ? <CheckIcon className="size-3" aria-hidden /> : index + 1}
                      </span>
                      <span className={cn(state === "current" && "font-medium text-foreground")}>{item.short}</span>
                    </li>
                  );
                })}
              </ol>
              <Separator className="my-3" />
              <p className="px-2 text-xs leading-relaxed text-muted-foreground">
                This setup flow runs in demo mode. Preferences stay in this browser and are not sent to a backend.
              </p>
            </aside>

            <section className="flex min-h-[28rem] flex-col p-5 md:p-7" aria-labelledby="onboarding-step-title">
              <div className="flex flex-1 flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  <p className="text-[11px] font-semibold tracking-wider text-primary uppercase">
                    Step {step + 1} of {STEPS.length}
                  </p>
                  <h1 id="onboarding-step-title" className="text-xl font-semibold tracking-tight text-balance">
                    {current.title}
                  </h1>
                </div>

                {current.id === "welcome" ? (
                  <div className="flex flex-col gap-4">
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      ForgeIQ turns pull requests, dependencies, and security alerts into verified findings and
                      approval-controlled fix pull requests. <span className="font-medium text-foreground">Understand. Review. Secure. Remediate.</span>
                    </p>
                    <ul className="grid gap-2.5 sm:grid-cols-2">
                      {[
                        { icon: FolderTreeIcon, title: "Understand", text: "Repository intelligence, dependency graph, and architecture policies." },
                        { icon: SparklesIcon, title: "Review", text: "Deterministic rules plus five evidence-validated AI specialists." },
                        { icon: ShieldCheckIcon, title: "Secure", text: "Dependabot, code scanning, secret scanning, SARIF, and malware feeds." },
                        { icon: WrenchIcon, title: "Remediate", text: "Validated patches published as draft fix PRs after human approval." },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <li key={item.title} className="flex gap-3 rounded-lg border bg-background/60 p-3">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                              <Icon className="size-4" aria-hidden />
                            </span>
                            <div className="flex flex-col gap-0.5">
                              <span className="text-sm font-medium">{item.title}</span>
                              <span className="text-xs leading-relaxed text-muted-foreground">{item.text}</span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <Alert>
                      <CircleAlertIcon aria-hidden />
                      <AlertTitle>This is a demo workspace</AlertTitle>
                      <AlertDescription>
                        Sample repositories, reviews, findings, and remediation jobs are loaded from typed fixtures so
                        you can explore every workflow without connecting a backend.
                      </AlertDescription>
                    </Alert>
                  </div>
                ) : null}

                {current.id === "github" ? (
                  <div className="flex flex-col gap-4">
                    <Alert>
                      <GitHubMark aria-hidden />
                      <AlertTitle>No GitHub App installation is confirmed</AlertTitle>
                      <AlertDescription>
                        Installation state comes from the ForgeIQ backend. In this demo the GitHub integration is{" "}
                        <span className="font-medium">{github.connected ? "connected" : "not connected"}</span>; nothing
                        was installed or authorized by proceeding.
                      </AlertDescription>
                    </Alert>
                    <Card size="sm" className="bg-background/60">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <GitHubMark aria-hidden />
                          GitHub App · {github.appSlug}
                        </CardTitle>
                        <CardDescription>
                          The app requests read access to security alerts and write access to contents, pull requests,
                          and checks so it can post review summaries and draft fix PRs.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-3">
                        <ul className="grid gap-1.5 text-xs text-muted-foreground sm:grid-cols-2">
                          {github.permissions.map((permission) => (
                            <li key={permission.name} className="flex items-start gap-1.5">
                              <span className="mt-1 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                              <span>
                                <span className="font-medium text-foreground">{permission.name}</span> · {permission.level}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <div className="flex flex-wrap items-center gap-2">
                          <Dialog open={githubDialogOpen} onOpenChange={setGithubDialogOpen}>
                            <DialogTrigger asChild>
                              <Button size="sm" variant="outline">
                                <GitHubMark data-icon="inline-start" aria-hidden />
                                Connect GitHub App
                              </Button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-lg">
                              <DialogHeader>
                                <DialogTitle>GitHub App installation requires the backend</DialogTitle>
                                <DialogDescription>
                                  ForgeIQ installs its GitHub App through the server-side installation flow. No
                                  installation was started from this demo.
                                </DialogDescription>
                              </DialogHeader>
                              <div className="flex flex-col gap-3 text-sm">
                                <p className="leading-relaxed text-muted-foreground">
                                  A production deployment needs these server-only values before the Connect button can
                                  open GitHub&apos;s install screen:
                                </p>
                                <ul className="flex flex-col gap-1.5 rounded-lg border bg-muted/40 p-3 font-mono text-xs">
                                  <li>GITHUB_APP_ID</li>
                                  <li>GITHUB_APP_PRIVATE_KEY</li>
                                  <li>GITHUB_WEBHOOK_SECRET</li>
                                  <li>FORGEIQ_WEBHOOK_BASE_URL</li>
                                </ul>
                                <p className="text-xs leading-relaxed text-muted-foreground">
                                  Credentials stay on the server. The web app only receives the installation state,
                                  repository selection, and permission list shown on this step.
                                </p>
                              </div>
                              <DialogFooter>
                                <Button onClick={() => setGithubDialogOpen(false)}>Close</Button>
                              </DialogFooter>
                            </DialogContent>
                          </Dialog>
                          <span className="text-xs text-muted-foreground">Shows the required configuration; installs nothing.</span>
                        </div>
                      </CardContent>
                    </Card>
                    <Label htmlFor="github-demo-ack" className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm font-normal">
                      <Checkbox
                        id="github-demo-ack"
                        checked={githubAcknowledged}
                        onCheckedChange={(checked) => setGithubAcknowledged(checked === true)}
                        className="mt-0.5"
                      />
                      <span className="flex flex-col gap-0.5">
                        <span className="font-medium">Continue with demo repositories</span>
                        <span className="text-xs leading-relaxed text-muted-foreground">
                          I understand no GitHub App is installed and the repositories on the next step are demo fixtures.
                        </span>
                      </span>
                    </Label>
                  </div>
                ) : null}

                {current.id === "repositories" ? (
                  <div className="flex flex-col gap-3">
                    <p className="text-sm text-muted-foreground">
                      Choose which repositories ForgeIQ should index, review, and monitor for security findings.
                    </p>
                    <ul className="flex flex-col gap-2">
                      {options.repositories.map((repo) => {
                        const checked = selectedRepos.includes(repo.id);
                        const supported = repo.analysisLanguages.length > 0;
                        return (
                          <li key={repo.id}>
                            <Label
                              htmlFor={`repo-${repo.id}`}
                              className={cn(
                                "flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-colors",
                                checked ? "border-primary/40 bg-accent/40" : "hover:bg-muted/40"
                              )}
                            >
                              <Checkbox
                                id={`repo-${repo.id}`}
                                checked={checked}
                                onCheckedChange={(value) => toggleRepo(repo.id, value === true)}
                                className="mt-0.5"
                              />
                              <span className="flex min-w-0 flex-1 flex-col gap-1">
                                <span className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-sm font-medium">{repo.fullName}</span>
                                  <Badge variant="outline">{repo.primaryLanguage}</Badge>
                                  {supported ? (
                                    <Badge variant="secondary">
                                      {repo.analysisLanguages.length} analyzed {repo.analysisLanguages.length === 1 ? "language" : "languages"}
                                    </Badge>
                                  ) : (
                                    <Badge variant="destructive">not analyzable</Badge>
                                  )}
                                </span>
                                <span className="text-xs leading-relaxed text-muted-foreground">{repo.description}</span>
                                {!supported ? (
                                  <span className="text-[11px] text-warning">
                                    Review engine does not analyze this language set — only metadata and security sync will run.
                                  </span>
                                ) : null}
                              </span>
                            </Label>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="text-xs text-muted-foreground" aria-live="polite">
                      {selectedRepos.length} of {options.repositories.length} repositories selected
                    </p>
                  </div>
                ) : null}

                {current.id === "automation" ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-2">
                      {[
                        {
                          id: "autoReviewOnOpen",
                          label: "Automatically review pull requests when they open",
                          detail: "Queues a review run through the durable queue; manual runs are always available.",
                        },
                        {
                          id: "skipDraftPullRequests",
                          label: "Skip draft pull requests",
                          detail: "Drafts are reviewed once they are marked ready for review.",
                        },
                        {
                          id: "securityReviewEnforced",
                          label: "Enforce the security specialist",
                          detail: "Security review runs even when the minimum severity threshold is not met.",
                        },
                      ].map((row) => (
                        <div key={row.id} className="flex items-start justify-between gap-4 rounded-lg border p-3">
                          <div className="flex flex-col gap-0.5">
                            <Label htmlFor={row.id} className="text-sm font-medium">
                              {row.label}
                            </Label>
                            <p className="text-xs leading-relaxed text-muted-foreground">{row.detail}</p>
                          </div>
                          <Switch
                            id={row.id}
                            checked={automation[row.id as "autoReviewOnOpen" | "skipDraftPullRequests" | "securityReviewEnforced"]}
                            onCheckedChange={(checked) =>
                              setAutomation((prev) => ({ ...prev, [row.id]: checked }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="comment-threshold" className="text-sm font-medium">
                        Minimum severity to comment on the pull request
                      </Label>
                      <Select
                        value={automation.commentSeverityThreshold}
                        onValueChange={(value) =>
                          setAutomation((prev) => ({ ...prev, commentSeverityThreshold: value as Severity }))
                        }
                      >
                        <SelectTrigger id="comment-threshold" className="w-full sm:w-56">
                          <SelectValue>
                            {automation.commentSeverityThreshold.charAt(0).toUpperCase() +
                              automation.commentSeverityThreshold.slice(1)}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {SEVERITIES.map((severity) => (
                              <SelectItem key={severity} value={severity}>
                                {severity.charAt(0).toUpperCase() + severity.slice(1)}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Findings below this severity are still stored in the review, just not posted as inline PR comments.
                      </p>
                    </div>
                    <fieldset className="flex flex-col gap-2">
                      <legend className="text-sm font-medium">Required review specialists</legend>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {SPECIALIST_OPTIONS.map((specialist) => {
                          const checked = automation.requiredSpecialists.includes(specialist.id);
                          return (
                            <Label
                              key={specialist.id}
                              htmlFor={`specialist-${specialist.id}`}
                              className={cn(
                                "flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 font-normal",
                                checked && "border-primary/40 bg-accent/40"
                              )}
                            >
                              <Checkbox
                                id={`specialist-${specialist.id}`}
                                checked={checked}
                                onCheckedChange={(value) => toggleSpecialist(specialist.id, value === true)}
                                className="mt-0.5"
                              />
                              <span className="flex flex-col gap-0.5">
                                <span className="text-sm font-medium">{specialist.label}</span>
                                <span className="text-xs leading-relaxed text-muted-foreground">{specialist.detail}</span>
                              </span>
                            </Label>
                          );
                        })}
                      </div>
                      {automation.requiredSpecialists.length === 0 ? (
                        <p className="text-xs text-destructive" role="alert">
                          Select at least one required specialist.
                        </p>
                      ) : null}
                    </fieldset>
                  </div>
                ) : null}

                {current.id === "ai" ? (
                  <div className="flex flex-col gap-4">
                    <Alert>
                      <SparklesIcon aria-hidden />
                      <AlertTitle>AI review is opt-in</AlertTitle>
                      <AlertDescription>
                        Deterministic rules and security sync run without any AI provider. Source excerpts are sent to
                        a model provider only when you enable AI review here.
                      </AlertDescription>
                    </Alert>
                    <RadioGroup
                      value={aiChoice}
                      onValueChange={(value) => {
                        setAiChoice(value);
                        setAiError(null);
                        if (value === "none") setAiOptIn(false);
                      }}
                      className="flex flex-col gap-2"
                    >
                      <Label
                        htmlFor="ai-none"
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal",
                          aiChoice === "none" && "border-primary/40 bg-accent/40"
                        )}
                      >
                        <RadioGroupItem id="ai-none" value="none" className="mt-0.5" />
                        <span className="flex flex-col gap-0.5">
                          <span className="text-sm font-medium">Not now — keep AI review off</span>
                          <span className="text-xs leading-relaxed text-muted-foreground">
                            You can configure a provider later in Settings → AI Providers.
                          </span>
                        </span>
                      </Label>
                      {options.providers.map((provider) => (
                        <Label
                          key={provider.id}
                          htmlFor={`ai-${provider.id}`}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal",
                            aiChoice === provider.id && "border-primary/40 bg-accent/40"
                          )}
                        >
                          <RadioGroupItem id={`ai-${provider.id}`} value={provider.id} className="mt-0.5" />
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                              {provider.name}
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {provider.model}
                              </Badge>
                            </span>
                            <span className="text-xs leading-relaxed text-muted-foreground">
                              API keys are entered later in Settings → AI Providers and stored server-side only.
                            </span>
                          </span>
                        </Label>
                      ))}
                    </RadioGroup>
                    <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                      <div className="flex flex-col gap-0.5">
                        <Label htmlFor="ai-opt-in" className="text-sm font-medium">
                          Enable AI review (opt-in)
                        </Label>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Required before any source excerpt is sent to {selectedProvider ? selectedProvider.name : "a provider"}.
                        </p>
                      </div>
                      <Switch
                        id="ai-opt-in"
                        checked={aiOptIn}
                        disabled={aiChoice === "none"}
                        onCheckedChange={(checked) => {
                          setAiOptIn(checked);
                          if (checked) setAiError(null);
                        }}
                      />
                    </div>
                    {aiError ? (
                      <p className="text-xs text-destructive" role="alert">
                        {aiError}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {current.id === "disclosure" ? (
                  <div className="flex flex-col gap-4">
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      Review how ForgeIQ handles source code and security data before finishing setup. These
                      acknowledgements are required.
                    </p>
                    <div className="flex flex-col gap-2">
                      {[
                        {
                          key: "sourceCodeDisclosure" as const,
                          title: "Source-code disclosure to AI providers",
                          detail:
                            "AI review is opt-in. When enabled, changed source excerpts, diffs, and relevant finding context are sent to the provider assigned to each specialist. Repository content is treated as untrusted input.",
                        },
                        {
                          key: "remediationApproval" as const,
                          title: "Human approval before any fix PR",
                          detail:
                            "Validation and independent review produce a validated patch only. A human must approve before a draft fix PR is published; ForgeIQ never merges code, never auto-publishes secret findings, and escalates malware findings.",
                        },
                        {
                          key: "retentionPolicy" as const,
                          title: "Findings retention and secret handling",
                          detail:
                            "Findings and audit events are retained for the organization's retention window (default 180 days). Secret findings recommend revocation and never store replacement secret material.",
                        },
                      ].map((row) => (
                        <Label
                          key={row.key}
                          htmlFor={`disclosure-${row.key}`}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal",
                            disclosure[row.key] && "border-primary/40 bg-accent/40"
                          )}
                        >
                          <Checkbox
                            id={`disclosure-${row.key}`}
                            checked={disclosure[row.key]}
                            onCheckedChange={(checked) =>
                              setDisclosure((prev) => ({ ...prev, [row.key]: checked === true }))
                            }
                            className="mt-0.5"
                          />
                          <span className="flex flex-col gap-0.5">
                            <span className="text-sm font-medium">I understand: {row.title}</span>
                            <span className="text-xs leading-relaxed text-muted-foreground">{row.detail}</span>
                          </span>
                        </Label>
                      ))}
                    </div>
                    {disclosureErrors.length > 0 ? (
                      <Alert variant="destructive">
                        <CircleAlertIcon aria-hidden />
                        <AlertTitle>Confirm all disclosures to continue</AlertTitle>
                        <AlertDescription>
                          <ul className="list-disc pl-4">
                            {disclosureErrors.map((error) => (
                              <li key={error}>{error}</li>
                            ))}
                          </ul>
                        </AlertDescription>
                      </Alert>
                    ) : null}
                  </div>
                ) : null}

                {current.id === "complete" ? (
                  <div className="flex flex-col gap-4">
                    <Alert>
                      <RocketIcon aria-hidden />
                      <AlertTitle>Setup complete in demo mode</AlertTitle>
                      <AlertDescription>
                        These preferences are recorded in this browser only. Connect the ForgeIQ backend and a GitHub
                        App installation to apply them to real repositories.
                      </AlertDescription>
                    </Alert>
                    <dl className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border bg-background/60 p-3">
                        <dt className="text-xs text-muted-foreground">GitHub organization</dt>
                        <dd className="mt-0.5 text-sm font-medium">
                          {github.account} <span className="font-normal text-muted-foreground">· demo repositories (no installation)</span>
                        </dd>
                      </div>
                      <div className="rounded-lg border bg-background/60 p-3">
                        <dt className="text-xs text-muted-foreground">Repositories</dt>
                        <dd className="mt-0.5 text-sm font-medium">{selectedRepos.length} selected</dd>
                        <dd className="mt-0.5 truncate text-xs text-muted-foreground" title={selectedRepoNames.join(", ")}>
                          {selectedRepoNames.join(", ")}
                        </dd>
                      </div>
                      <div className="rounded-lg border bg-background/60 p-3">
                        <dt className="text-xs text-muted-foreground">Review automation</dt>
                        <dd className="mt-0.5 text-sm font-medium">
                          {automation.autoReviewOnOpen ? "Auto-review on open" : "Manual review only"}
                          {automation.skipDraftPullRequests ? " · drafts skipped" : " · drafts included"}
                        </dd>
                        <dd className="mt-0.5 text-xs text-muted-foreground">
                          {automation.requiredSpecialists.join(", ")} · comments from {automation.commentSeverityThreshold}
                        </dd>
                      </div>
                      <div className="rounded-lg border bg-background/60 p-3">
                        <dt className="text-xs text-muted-foreground">AI provider</dt>
                        <dd className="mt-0.5 text-sm font-medium">
                          {selectedProvider && aiOptIn ? `${selectedProvider.name} · ${selectedProvider.model}` : "No provider — AI review off"}
                        </dd>
                        <dd className="mt-0.5 text-xs text-muted-foreground">
                          {selectedProvider && aiOptIn ? "Opt-in enabled; API key configured in settings." : "Deterministic rules and security sync still run."}
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button asChild>
                        <Link href="/app">
                          Open dashboard
                          <ArrowRightIcon data-icon="inline-end" aria-hidden />
                        </Link>
                      </Button>
                      <Button variant="outline" asChild>
                        <Link href="/app/settings/github">Review GitHub integration</Link>
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>

              {!isLast ? (
                <div className="mt-6 flex items-center justify-between gap-2 border-t pt-4">
                  <Button variant="ghost" size="sm" onClick={goBack} disabled={step === 0}>
                    <ArrowLeftIcon data-icon="inline-start" aria-hidden />
                    Back
                  </Button>
                  <div className="flex items-center gap-2">
                    {current.id === "repositories" && selectedRepos.length === 0 ? (
                      <span className="text-xs text-destructive" role="alert">
                        Select at least one repository
                      </span>
                    ) : null}
                    <Button size="sm" onClick={goNext} disabled={!canContinue}>
                      {current.id === "welcome" ? "Start setup" : current.id === "disclosure" ? "Finish setup" : "Continue"}
                      <ArrowRightIcon data-icon="inline-end" aria-hidden />
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-6 flex items-center justify-between gap-2 border-t pt-4">
                  <Button variant="ghost" size="sm" onClick={goBack}>
                    <ArrowLeftIcon data-icon="inline-start" aria-hidden />
                    Back
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      toast.info("Demo setup only", {
                        description: "Preferences were not sent to a backend. Configure real values in Settings.",
                      })
                    }
                  >
                    <KeyRoundIcon data-icon="inline-start" aria-hidden />
                    Save as demo preset
                  </Button>
                </div>
              )}
            </section>
          </div>
        </Card>
      </main>

      <footer className="border-t px-4 py-3 text-center text-[11px] text-muted-foreground md:px-6">
        ForgeIQ setup · demo provider · already have an organization?{" "}
        <Link href="/app/settings/github" className="font-medium text-primary hover:underline">
          Check GitHub integration status
        </Link>
      </footer>
    </div>
  );
}
