import type { PullRequestAuthor } from "../types";
import { buildReviewDetail, type ReviewSeed, toReviewRunSummary } from "./review-builder";

const maya: PullRequestAuthor = { login: "maya-chen", name: "Maya Chen", initials: "MC", avatarTone: "indigo" };
const arjun: PullRequestAuthor = { login: "arjun-patel", name: "Arjun Patel", initials: "AP", avatarTone: "emerald" };
const lena: PullRequestAuthor = { login: "lena-ortiz", name: "Lena Ortiz", initials: "LO", avatarTone: "amber" };
const sam: PullRequestAuthor = { login: "sam-okafor", name: "Sam Okafor", initials: "SO", avatarTone: "rose" };
const priya: PullRequestAuthor = { login: "priya-nair", name: "Priya Nair", initials: "PN", avatarTone: "slate" };
const diego: PullRequestAuthor = { login: "diego-ramos", name: "Diego Ramos", initials: "DR", avatarTone: "indigo" };
const dependabot: PullRequestAuthor = {
  login: "dependabot[bot]",
  name: "Dependabot",
  initials: "DB",
  avatarTone: "slate",
};

const FORGEIQ = { repositoryId: "repo-forgeiq", repositoryFullName: "khulnasoft-bot/forgeiq" };
const GATEWAY = { repositoryId: "repo-gateway-edge", repositoryFullName: "khulnasoft-bot/gateway-edge" };
const INGEST = { repositoryId: "repo-alert-ingest", repositoryFullName: "khulnasoft-bot/alert-ingest" };
const SANDBOX = { repositoryId: "repo-sandbox-runner", repositoryFullName: "khulnasoft-bot/sandbox-runner" };
const INFRA = { repositoryId: "repo-infra-live", repositoryFullName: "khulnasoft-bot/infra-live" };

const seeds: ReviewSeed[] = [
  // -----------------------------------------------------------------------
  // PR #482 — flagship review workspace
  // -----------------------------------------------------------------------
  {
    id: "pr-482",
    number: 482,
    title: "feat(reviewer): add retry budget for Anthropic tool-use loops",
    description:
      "Adds a per-review retry budget shared across specialist passes and a provider-aware retry loop for transient 429/5xx responses. The budget is opt-in and defaults to 3 model calls when unset.",
    ...FORGEIQ,
    author: maya,
    headBranch: "feat/reviewer-retry-budget",
    baseBranch: "main",
    headSha: "8f3c2a1b4d5e6f708192a3b4c5d6e7f8091a2b3c",
    baseSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    state: "open",
    createdAtMin: 290,
    updatedMin: 12,
    lastActivityMin: 6,
    ciStatus: "passing",
    reviewStatus: "completed",
    risk: "high",
    riskScore: 68,
    commits: 4,
    labels: ["reviewer", "ai-provider", "needs-fix"],
    files: [
      {
        path: "packages/reviewer/src/router.ts",
        summary: "Routes specialist passes through a retry budget and new provider endpoint resolution.",
        diff: `@@ -17,7 +17,9 @@ import type { ReviewModelProvider } from "./provider.js";
 import type { ReviewRequest, SpecialistResult } from "./types.js";
 import { createProvider } from "./providers.js";
-import { DEFAULT_SPECIALISTS } from "./constants.js";
+import { createBudget } from "./budget.js";
+import { createLogger } from "./logger.js";
+import { isRetryableProviderError } from "./errors.js";
 
 const logger = createLogger({ scope: "reviewer.router" });
 
@@ -31,7 +33,11 @@ export function resolveProviderEndpoint(config: ProviderConfig): string {
-  return config.baseUrl ?? "https://api.openai.com/v1";
+  const endpoint = config.baseUrl ?? process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";
+  return endpoint.replace(/\\/$/, "");
 }
 
@@ -58,18 +64,42 @@ export async function runSpecialistPass(input: RouterInput): Promise<SpecialistResult> {
   const config = getProviderConfig(input.providerId);
-  const provider = createProvider(config);
-  const result = await provider.review(input.request);
-  return result;
+  const provider = createProvider(config);
+  const budget = createBudget({ maxCalls: input.maxModelCalls ?? 3 });
+  const requestContext = createRequestContext(config, input.request);
+  let lastError: unknown = null;
+
+  for (let attempt = 0; attempt < budget.maxCalls; attempt += 1) {
+    try {
+      const result = await provider.review({ ...input.request, attempt });
+      budget.record({ specialist: input.specialist, tokens: result.usage });
+      return result;
+    } catch (error) {
+      lastError = error;
+      if (!isRetryableProviderError(error)) {
+        throw error;
+      }
+      logger.warn({
+        provider: config.id,
+        specialist: input.specialist,
+        attempt,
+        headers: requestContext.headers,
+        error
+      }, "provider retry failed");
+    }
+  }
+
+  throw lastError ?? new Error("Review specialist exhausted its retry budget");
 }`,
      },
      {
        path: "packages/reviewer/src/budget.ts",
        summary: "Introduces a shared RetryBudget with reservation, recording, and usage snapshots.",
        diff: `@@ -6,14 +6,38 @@ export interface BudgetOptions {
   maxCalls: number;
 }
 
-export function createBudget(maxCalls: number): RetryBudget {
-  return { maxCalls, used: 0, specialists: new Map() };
+export function createBudget(options: BudgetOptions): RetryBudget {
+  const state: RetryBudgetState = { used: 0, specialists: new Map() };
+  const snapshot = () => structuredClone(state.specialists);
+
+  return {
+    maxCalls: options.maxCalls,
+    get remaining() {
+      return options.maxCalls - state.used;
+    },
+    record({ specialist }) {
+      state.used += 1;
+      state.specialists.set(specialist, (state.specialists.get(specialist) ?? 0) + 1);
+      return snapshot();
+    },
+    async consume(specialist, work) {
+      if (state.used >= options.maxCalls) {
+        throw new BudgetExceededError(specialist);
+      }
+      try {
+        return await work();
+      } finally {
+        state.used += 1;
+        state.specialists.set(specialist, (state.specialists.get(specialist) ?? 0) + 1);
+      }
+    }
+  };
 }`,
      },
      {
        path: "packages/reviewer/src/anthropic-provider.ts",
        summary: "Adds a retry loop for 429 and 5xx provider responses.",
        diff: `@@ -50,12 +50,26 @@ export class AnthropicProvider implements ReviewModelProvider {
-    const response = await this.fetchImpl(url, { method: "POST", headers, body });
-    if (!response.ok) {
-      throw new ProviderHttpError(response.status);
-    }
-    return parseAnthropicResponse(await response.json());
+    let attempts = 0;
+    while (attempts <= this.maxAttempts) {
+      attempts += 1;
+      const response = await this.fetchImpl(url, { method: "POST", headers, body });
+      if (response.ok) {
+        return parseAnthropicResponse(await response.json());
+      }
+      if (response.status === 429) {
+        continue;
+      }
+      if (response.status >= 500) {
+        await sleep(this.backoffMs * attempts);
+        continue;
+      }
+      throw new ProviderHttpError(response.status);
+    }
+
+    throw new ProviderHttpError(429, "retry attempts exhausted");
   }`,
      },
      {
        path: "packages/reviewer/src/router.test.ts",
        summary: "Adds retry happy-path and budget assertion tests.",
        diff: `@@ -1,5 +1,7 @@ import { describe, it } from "node:test";
 import assert from "node:assert/strict";
 import { runSpecialistPass } from "./router.js";
+import { createBudget } from "./budget.js";
+import { FakeProvider } from "./test-helpers.js";
 
 describe("runSpecialistPass", () => {
@@ -38,4 +40,22 @@ describe("runSpecialistPass", () => {
     assert.equal(result.findings.length, 0);
   });
+
+  it("retries retryable provider errors until budget is exhausted", async () => {
+    const provider = new FakeProvider({ failures: [503, 503, 200] });
+    const result = await runSpecialistPass({ provider, specialist: "security", maxModelCalls: 3 });
+    assert.equal(result.findings.length, 0);
+    assert.equal(provider.calls, 3);
+  });
+
+  it("records specialist usage against the shared budget", async () => {
+    const budget = createBudget({ maxCalls: 2 });
+    await budget.consume("security", async () => "ok");
+    assert.equal(budget.remaining, 1);
+  });
+
+  it("aborts when the caller signal is already cancelled", async () => {
+    // covered in router.integration.test.ts
+  });
 });`,
      },
      {
        path: "packages/contracts/src/index.ts",
        summary: "Additive retry budget usage contracts.",
        diff: `@@ -402,6 +402,18 @@ export interface ReviewModelCallUsage {
   estimatedCostUsd: number | null;
   requestId: string | null;
 }
 
+export interface RetryBudgetUsage {
+  specialist: ReviewModelCallUsage["specialist"];
+  attempts: number;
+  maxAttempts: number;
+}
+
+export interface ReviewRetrySummary {
+  budget: RetryBudgetUsage[];
+  exhausted: boolean;
+  lastProviderStatus: number | null;
+}
+
 export interface ReviewModelUsageSummary {`,
      },
      {
        path: "packages/reviewer/src/types.ts",
        summary: "Request context and budget reason types.",
        diff: `@@ -28,6 +28,16 @@ export interface ReviewRequest {
   specialist: ReviewSpecialist;
   maxOutputTokens: number;
 }
+
+export interface RequestContext {
+  baseUrl: string;
+  headers: Record<string, string>;
+  requestId: string;
+  attempt: number;
+}
+
+export type BudgetExceededReason = "max-calls" | "timeout" | "aborted";
 
 export interface SpecialistResult {`,
      },
    ],
    findings: [
      {
        id: "f-482-1",
        ruleId: "security/sensitive-data-in-log",
        title: "Retry warning logs provider request headers",
        severity: "critical",
        confidence: 0.94,
        category: "security",
        path: "packages/reviewer/src/router.ts",
        anchor: "headers: requestContext.headers,",
        evidence: `logger.warn({
  provider: config.id,
  specialist: input.specialist,
  attempt,
  headers: requestContext.headers,
  error
}, "provider retry failed");`,
        message:
          "When a provider retry fails, the router logs the entire request context, including the Authorization and x-api-key headers used for model calls. Structured logs are shipped to the shared observability pipeline, so a single transient 429 exposes the workspace's provider credential to anyone with log access.",
        whyItMatters:
          "Provider keys allow arbitrary spend and access to customer source code embedded in review prompts. Log retention outlives token rotation, and log readers are not limited to reviewers.",
        recommendation:
          "Log only allowlisted retry metadata: provider id, specialist, attempt, HTTP status, and requestId. Never serialize request headers; if debugging is needed, log header names or a hash of the credential.",
        suggestedPatch: `logger.warn({
  provider: config.id,
  specialist: input.specialist,
  attempt,
  status: providerStatus(error),
  requestId: requestContext.requestId
}, "provider retry failed");`,
      },
      {
        id: "f-482-2",
        ruleId: "reliability/budget-reserved-after-settle",
        title: "Retry budget is charged after the provider call settles",
        severity: "high",
        confidence: 0.88,
        category: "reliability",
        path: "packages/reviewer/src/budget.ts",
        anchor: "return await work();",
        anchorEnd: "state.specialists.set(specialist, (state.specialists.get(specialist) ?? 0) + 1);",
        evidence: `try {
  return await work();
} finally {
  state.used += 1;
  state.specialists.set(specialist, (state.specialists.get(specialist) ?? 0) + 1);
}`,
        message:
          "consume() checks state.used before awaiting but increments it only in finally. Concurrent specialists all observe the same used value while their calls are in flight, so a review configured with maxCalls: 3 can start all five specialists. Failed or aborted work is still charged, and record() increments used a second time for the same call.",
        whyItMatters:
          "The retry budget exists to bound provider spend and latency. Reserving after settlement lets a busy review exceed both limits, and double counting silently reduces the budget for later specialists.",
        recommendation:
          "Reserve the call synchronously before awaiting, refund the reservation when the error proves the provider was never reached, and make record() track only per-specialist attribution.",
        suggestedPatch: `async consume(specialist, work) {
  if (state.used >= options.maxCalls) {
    throw new BudgetExceededError(specialist);
  }
  state.used += 1;
  const bump = () => state.specialists.set(specialist, (state.specialists.get(specialist) ?? 0) + 1);
  try {
    const result = await work();
    bump();
    return result;
  } catch (error) {
    if (!providerWasReached(error)) state.used -= 1;
    throw error;
  }
}`,
      },
      {
        id: "f-482-3",
        ruleId: "reliability/retry-without-backoff",
        title: "429 responses retry immediately without honoring Retry-After",
        severity: "high",
        confidence: 0.85,
        category: "reliability",
        path: "packages/reviewer/src/anthropic-provider.ts",
        anchor: "if (response.status === 429) {",
        evidence: `if (response.status === 429) {
  continue;
}`,
        message:
          "Rate-limited responses loop immediately, consuming the whole retry budget within milliseconds and amplifying the provider's limit. The retry-after header is ignored and no backoff or jitter is applied.",
        whyItMatters:
          "Hammering a rate-limited provider causes cascading 429s across all reviews and can suspend the API key. Immediate retries are also the main driver of retry storms in shared gateways.",
        recommendation:
          "Parse retry-after (seconds or HTTP date), clamp it to a configured maximum, add jitter, and abort remaining retries once the delay would exceed the request deadline. Treat repeated 429s as a non-retryable error for the review run.",
        suggestedPatch: `if (response.status === 429) {
  const delay = clamp(parseRetryAfter(response.headers.get("retry-after")), 250, this.maxBackoffMs);
  await sleep(delay + jitter(this.backoffMs));
  continue;
}`,
      },
      {
        id: "f-482-4",
        ruleId: "correctness/off-by-one-retry-loop",
        title: "Retry loop allows maxAttempts + 1 provider calls",
        severity: "medium",
        confidence: 0.81,
        category: "correctness",
        path: "packages/reviewer/src/anthropic-provider.ts",
        anchor: "while (attempts <= this.maxAttempts) {",
        evidence: `let attempts = 0;
while (attempts <= this.maxAttempts) {
  attempts += 1;
  // provider call
}`,
        message:
          "attempts starts at 0 and the loop condition is <=, so the provider is called maxAttempts + 1 times. This diverges from the budget the router reserves for the specialist.",
        whyItMatters:
          "Budget accounting in the router assumes at most maxAttempts calls; an extra call breaks spend limits and makes retry tests flaky.",
        recommendation:
          "Use while (attempts < this.maxAttempts) or increment before checking the condition, and add a test asserting fetch is called exactly maxAttempts times.",
        suggestedPatch: `let attempts = 0;
while (attempts < this.maxAttempts) {
  attempts += 1;
  // provider call
}`,
      },
      {
        id: "f-482-5",
        ruleId: "security/unvalidated-provider-endpoint",
        title: "OPENAI_BASE_URL override is used without host validation",
        severity: "medium",
        confidence: 0.78,
        category: "security",
        path: "packages/reviewer/src/router.ts",
        anchor: 'const endpoint = config.baseUrl ?? process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";',
        evidence: `const endpoint = config.baseUrl ?? process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";
return endpoint.replace(/\\/$/, "");`,
        message:
          "The resolved endpoint accepts any value from OPENAI_BASE_URL or provider config and only strips a trailing slash. A misconfigured environment can redirect review prompts and Authorization headers to an arbitrary host, including over plain HTTP.",
        whyItMatters:
          "Source excerpts, finding context, and the provider credential travel in the same request. An attacker-controlled endpoint receives all three.",
        recommendation:
          "Require https, validate the host against an operator-managed allowlist, and reject non-http(s) schemes before dispatch. Treat endpoint overrides as server-side configuration only.",
        suggestedPatch: `const endpoint = resolveProviderEndpoint(config);
if (!endpoint.startsWith("https://") || !isAllowedProviderHost(new URL(endpoint).hostname)) {
  throw new ProviderConfigError("Provider endpoint is not on the allowlist");
}`,
      },
      {
        id: "f-482-6",
        ruleId: "testing/uncovered-retry-exhaustion",
        title: "Retry exhaustion and abort paths are untested",
        severity: "low",
        confidence: 0.74,
        category: "testing",
        path: "packages/reviewer/src/router.test.ts",
        anchor: 'it("retries retryable provider errors until budget is exhausted", async () => {',
        evidence: `it("retries retryable provider errors until budget is exhausted", async () => {
  const provider = new FakeProvider({ failures: [503, 503, 200] });
  const result = await runSpecialistPass({ provider, specialist: "security", maxModelCalls: 3 });
  assert.equal(result.findings.length, 0);
  assert.equal(provider.calls, 3);
});`,
        message:
          "The new tests cover a happy retry path and one budget assertion. Nothing asserts that the provider stops after the budget, that backoff delays are observed for 429s, or that a cancelled caller aborts cleanly — the abort case is an empty placeholder.",
        whyItMatters:
          "The critical and high findings in this PR all live on paths these tests do not exercise, so regressions in budget accounting will pass CI.",
        recommendation:
          "Add tests for exhaustion (always failing provider throws the last error and calls === maxCalls), 429 backoff with an injected sleep, and AbortSignal cancellation that refunds the reservation.",
        suggestedPatch: `it("stops calling the provider once the budget is exhausted", async () => {
  const provider = new FakeProvider({ failures: [429, 429, 429] });
  await assert.rejects(() =>
    runSpecialistPass({ provider, specialist: "security", maxModelCalls: 3 })
  );
  assert.equal(provider.calls, 3);
});`,
      },
      {
        id: "f-482-7",
        ruleId: "performance/eager-struct-clone",
        title: "Budget snapshot deep-clones the specialist map on every recorded call",
        severity: "low",
        confidence: 0.68,
        category: "performance",
        path: "packages/reviewer/src/budget.ts",
        anchor: "const snapshot = () => structuredClone(state.specialists);",
        evidence: "const snapshot = () => structuredClone(state.specialists);",
        message:
          "Every record() call deep-clones the specialist map just to return usage, even though the caller only logs it when a retry succeeds or fails.",
        whyItMatters:
          "Specialist reviews record dozens of usage entries per PR; eager cloning adds allocation churn to a hot path for data that is rarely inspected.",
        recommendation:
          "Return a shallow frozen copy (Object.freeze([...state.specialists])) or build the snapshot lazily at the end of the pass.",
        suggestedPatch: "const snapshot = () => Object.freeze(Array.from(state.specialists.entries()));",
      },
    ],
    run: {
      startedMin: 11,
      durationMs: 18740,
      confidence: 0.89,
      summary:
        "Adds a per-review retry budget and a provider-aware retry loop for AI specialists. Routing is well-scoped and the budget is opt-in, but the error path logs full provider request headers, budget reservations settle too late under concurrency, and 429 handling retries without backoff. Merge after fixing the header logging and budget accounting.",
      areas: ["packages/reviewer", "packages/contracts", "review orchestration"],
      blastRadius:
        "Medium — every AI specialist call passes through this router, but deterministic rules are untouched and the budget defaults to the previous behaviour when unset.",
      riskNotes: [
        "Provider error path touches the request headers used for authentication.",
        "Retry accounting changes shared state across concurrent specialist passes.",
      ],
      mergeRationale:
        "High risk until credential logging and budget accounting are corrected. The retry path is covered for the happy path only.",
      factors: [
        { label: "Credential exposure in logs", impact: "negative", detail: "Critical finding: retry warning serializes request headers including Authorization." },
        { label: "Shared retry state", impact: "negative", detail: "Budget accounting leaks on abort and can exceed maxModelCalls under concurrency." },
        { label: "Blast radius", impact: "positive", detail: "Deterministic rules and non-AI review paths are unaffected." },
        { label: "Test coverage", impact: "neutral", detail: "Happy-path retry covered; exhaustion, 429 backoff, and abort paths are not." },
      ],
      positives: [
        "Retry budget is opt-in and defaults to three model calls when no value is configured.",
        "Provider adapters keep an injectable fetch, so retry behaviour stays testable without network access.",
        "Contract additions are additive and do not change the existing review result shape.",
      ],
      nextSteps: [
        "Redact request headers before logging the retry warning.",
        "Reserve budget before awaiting and refund explicitly on abort.",
        "Honor Retry-After with capped exponential backoff, and stop after exactly maxAttempts calls.",
        "Add exhaustion and abort tests to router.test.ts.",
      ],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "Anthropic",
      model: "claude-sonnet-4-5",
    },
    specialistOverrides: {
      security: { summary: "One critical finding: request headers are logged verbatim on retry failure. Also flagged the unvalidated OPENAI_BASE_URL override." },
      reliability: { summary: "Retry budget accounting and 429 handling both need fixes before merge." },
      correctness: { summary: "Off-by-one in the retry loop allows maxAttempts + 1 provider calls." },
      testing: { summary: "Retry happy path covered; exhaustion, timeout, and 429 backoff are missing." },
      performance: { summary: "Minor allocation in the budget snapshot on every recorded call." },
    },
  },

  // -----------------------------------------------------------------------
  // PR #479
  // -----------------------------------------------------------------------
  {
    id: "pr-479",
    number: 479,
    title: "fix(security): treat dismissed findings as sticky across syncs",
    description:
      "Makes human dismissals survive subsequent alert syncs. When a finding with status dismissed is observed again, only lastSeenAt is refreshed and the status is preserved.",
    ...FORGEIQ,
    author: arjun,
    headBranch: "fix/sticky-dismissals",
    baseBranch: "main",
    headSha: "c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f60718293a",
    baseSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    state: "open",
    createdAtMin: 420,
    updatedMin: 35,
    lastActivityMin: 24,
    ciStatus: "passing",
    reviewStatus: "completed",
    risk: "medium",
    riskScore: 42,
    commits: 2,
    labels: ["security", "findings-store"],
    files: [
      {
        path: "packages/security/src/sync.ts",
        summary: "Short-circuits reconciliation for dismissed findings.",
        diff: `@@ -84,9 +84,19 @@ export async function syncRepositorySecurityAlerts(options: SyncOptions) {
   for (const incoming of mapped) {
     const existing = store.getByFingerprint(incoming.fingerprint);
-    if (existing && existing.status !== "resolved") {
+    if (existing?.status === "dismissed") {
+      const next: SecurityFinding = {
+        ...existing,
+        lastSeenAt: incoming.lastSeenAt,
+        updatedAt: now
+      };
+      await store.upsert(next);
+      summary.unchanged += 1;
+      continue;
+    }
+    if (existing && existing.status !== "resolved") {
       await store.upsert({ ...incoming, id: existing.id, status: existing.status, createdAt: existing.createdAt });
       summary.unchanged += 1;
       continue;
     }`,
      },
      {
        path: "packages/security/src/sync.test.ts",
        summary: "Adds sticky-dismissal coverage.",
        diff: `@@ -60,6 +60,18 @@ describe("syncRepositorySecurityAlerts", () => {
     assert.equal(report.trend.resolvedFindings, 1);
   });
+
+  it("keeps a dismissed finding dismissed on the next sync", async () => {
+    const store = new InMemorySecurityFindingsStore();
+    await store.upsert({ ...baseFinding, status: "dismissed" });
+    const report = await syncRepositorySecurityAlerts({ ...baseOptions, store, fetchImpl });
+    const findings = await store.list();
+    assert.equal(findings[0]?.status, "dismissed");
+    assert.equal(report.summary.unchanged, 1);
+  });
 });`,
      },
    ],
    findings: [
      {
        id: "f-479-1",
        ruleId: "correctness/sticky-dismissal-freezes-evidence",
        title: "Sticky dismissal path freezes severity and evidence",
        severity: "medium",
        confidence: 0.8,
        category: "correctness",
        path: "packages/security/src/sync.ts",
        anchor: "lastSeenAt: incoming.lastSeenAt,",
        evidence: `const next: SecurityFinding = {
  ...existing,
  lastSeenAt: incoming.lastSeenAt,
  updatedAt: now
};`,
        message:
          "The sticky branch copies only lastSeenAt and updatedAt. If the provider escalates a previously dismissed finding (low → critical) or fixes the advisory version, the stored severity, title, and evidence never change, so the finding never re-enters triage.",
        whyItMatters:
          "Operators dismissed the alert they saw, not a future escalation of it. Freezing severity hides an upgrade in upstream impact and keeps stale fixedVersion data in remediation planning.",
        recommendation:
          "Merge provider-owned fields (severity, title, evidence, commitSha) while preserving status. Emit a status-history note when severity changes, and surface it for re-triage.",
        suggestedPatch: `const next: SecurityFinding = {
  ...incoming,
  id: existing.id,
  createdAt: existing.createdAt,
  status: "dismissed",
  payload: incoming.payload
};`,
      },
      {
        id: "f-479-2",
        ruleId: "testing/sticky-dismissal-same-alert",
        title: "Sticky dismissal test only replays an unchanged alert",
        severity: "low",
        confidence: 0.72,
        category: "testing",
        path: "packages/security/src/sync.test.ts",
        anchor: 'it("keeps a dismissed finding dismissed on the next sync", async () => {',
        evidence: `it("keeps a dismissed finding dismissed on the next sync", async () => {
  const store = new InMemorySecurityFindingsStore();
  await store.upsert({ ...baseFinding, status: "dismissed" });
  const report = await syncRepositorySecurityAlerts({ ...baseOptions, store, fetchImpl });
  const findings = await store.list();
  assert.equal(findings[0]?.status, "dismissed");
  assert.equal(report.summary.unchanged, 1);
});`,
        message:
          "The regression test replays the exact same alert that was dismissed. It would still pass if the sticky branch dropped severity changes, because severity is never mutated in the fixture.",
        whyItMatters:
          "The main risk of this change is silently discarding provider updates. The test locks in the behavior without covering that risk.",
        recommendation:
          "Add a fixture where the dismissed finding's severity and fixedVersion change upstream, and assert the stored severity is refreshed while status remains dismissed.",
        suggestedPatch: `it("refreshes severity on a dismissed finding without reopening it", async () => {
  const store = new InMemorySecurityFindingsStore();
  await store.upsert({ ...baseFinding, status: "dismissed", severity: "low" });
  fetchImpl.mockAlert({ ...repoAlert, severity: "critical" });
  await syncRepositorySecurityAlerts({ ...baseOptions, store, fetchImpl });
  const [finding] = await store.list();
  assert.equal(finding?.severity, "critical");
  assert.equal(finding?.status, "dismissed");
});`,
      },
    ],
    run: {
      startedMin: 26,
      durationMs: 12980,
      confidence: 0.86,
      summary:
        "Makes human dismissals sticky across alert syncs so an upstream alert cannot silently reopen a triaged decision. The new branch also freezes provider-owned fields, and the test only replays an unchanged alert.",
      areas: ["packages/security", "alert sync reconciliation"],
      blastRadius:
        "Low — only affects reconciliation of findings already dismissed by a human, and sync reports still count them.",
      riskNotes: ["Dismissed findings no longer refresh severity, evidence, or fixedVersion."],
      mergeRationale:
        "Medium — the intended behavior is right, but freezing provider fields removes the escalation signal operators rely on.",
      factors: [
        { label: "Dismissal precedence", impact: "positive", detail: "Human dismissals are no longer overwritten by provider state." },
        { label: "Evidence freshness", impact: "negative", detail: "Severity and fixedVersion updates are dropped for dismissed findings." },
        { label: "Scope", impact: "positive", detail: "Single reconciliation branch; existing statuses are untouched." },
      ],
      positives: [
        "Dismissal semantics now match the operator workflow described in PLAN.md.",
        "Sync reports still count sticky findings as unchanged, so trend metrics stay stable.",
      ],
      nextSteps: [
        "Merge provider-updated fields while preserving dismissed status.",
        "Add a regression test where a dismissed finding changes severity upstream.",
      ],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "OpenAI",
      model: "gpt-5-mini",
    },
  },

  // -----------------------------------------------------------------------
  // PR #476 — running review
  // -----------------------------------------------------------------------
  {
    id: "pr-476",
    number: 476,
    title: "refactor(remediation): extract sandbox execution check into pipeline",
    description:
      "Moves the optional sandbox execution step into runRemediationPipeline so every validation check is collected in one place and reported on the job.",
    ...FORGEIQ,
    author: lena,
    headBranch: "refactor/sandbox-check",
    baseBranch: "main",
    headSha: "e5f6a7b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e",
    baseSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    state: "open",
    createdAtMin: 160,
    updatedMin: 8,
    lastActivityMin: 4,
    ciStatus: "pending",
    reviewStatus: "running",
    risk: "medium",
    riskScore: 38,
    commits: 3,
    labels: ["remediation", "sandbox"],
    files: [
      {
        path: "packages/remediation/src/pipeline.ts",
        summary: "Appends a sandbox-execution validation check when execution is configured.",
        diff: `@@ -138,6 +138,20 @@ export async function runRemediationPipeline(options: PipelineOptions) {
     checks.push({ name: "independent-review", passed: review.passed, detail: review.summary });
   }
 
+  if (options.execution) {
+    const execution = await options.execution.run({
+      workspace: patchedWorkspace,
+      command: options.execution.command,
+      timeoutMs: options.execution.timeoutMs
+    });
+    checks.push({
+      name: "sandbox-execution",
+      passed: execution.exitCode === 0,
+      detail: execution.exitCode === 0 ? "command exited 0" : "exit " + execution.exitCode + ": " + execution.stderrTail
+    });
+  }
+
   const validation = { passed: checks.every((check) => check.passed), checks, ranAt: new Date().toISOString() };
 
   return { ok: validation.passed, job: transition(job, validation.passed ? "validated" : "failed"), validation };`,
      },
      {
        path: "packages/remediation/src/pipeline.test.ts",
        summary: "Adds sandbox check coverage.",
        diff: `@@ -212,6 +212,16 @@ describe("runRemediationPipeline", () => {
     assert.equal(result.job.state, "validated");
   });
+
+  it("appends a sandbox-execution check when execution is configured", async () => {
+    const execution = { run: async () => ({ exitCode: 0, stderrTail: "" }) };
+    const result = await runRemediationPipeline({ ...baseOptions, execution });
+    const checks = result.job.validation?.checks ?? [];
+    assert.ok(checks.some((check) => check.name === "sandbox-execution" && check.passed));
+  });
 });
`,
      },
    ],
    findings: [
      {
        id: "f-476-1",
        ruleId: "reliability/sandbox-throw-aborts-pipeline",
        title: "Sandbox runner errors abort the pipeline instead of failing a check",
        severity: "high",
        confidence: 0.83,
        category: "reliability",
        path: "packages/remediation/src/pipeline.ts",
        anchor: "const execution = await options.execution.run({",
        evidence: `const execution = await options.execution.run({
  workspace: patchedWorkspace,
  command: options.execution.command,
  timeoutMs: options.execution.timeoutMs
});`,
        message:
          "If the sandbox runner rejects — Docker daemon unavailable, image pull failure, timeout wrapper error — runRemediationPipeline throws and the job never records a validation result. Every validation check should be represented, with infrastructure failures shown as a failed sandbox-execution check rather than a crashed job.",
        whyItMatters:
          "Operators cannot tell a patch that fails tests from an unavailable runner. The job is retried without an audit event explaining why, and the finding stays in fix-validated limbo.",
        recommendation:
          "Wrap the execution call in try/catch, push a failed sandbox-execution check with the error detail, and continue to independent review so the job still reaches a terminal state.",
        suggestedPatch: `if (options.execution) {
  try {
    const execution = await options.execution.run({
      workspace: patchedWorkspace,
      command: options.execution.command,
      timeoutMs: options.execution.timeoutMs
    });
    checks.push({
      name: "sandbox-execution",
      passed: execution.exitCode === 0,
      detail: execution.exitCode === 0 ? "command exited 0" : "exit " + execution.exitCode + ": " + execution.stderrTail
    });
  } catch (error) {
    checks.push({ name: "sandbox-execution", passed: false, detail: "runner error: " + errorMessage(error) });
  }
}`,
      },
    ],
    run: {
      status: "running",
      startedMin: 3,
      durationMs: 4200,
      confidence: 0.62,
      summary:
        "Review in progress — deterministic rules finished with no findings and 2 of 5 specialists are complete. One reliability finding has been reported so far; the remaining specialists are still running.",
      areas: ["packages/remediation", "sandbox execution"],
      blastRadius: "Low — sandbox execution is optional and only enabled when a validation command is configured.",
      riskNotes: ["Failure handling of the sandbox runner is not covered yet."],
      mergeRationale:
        "Preliminary: reliability is still running. Hold merge until all specialists report and CI completes.",
      factors: [
        { label: "Failure handling", impact: "negative", detail: "Runner exceptions reject the pipeline instead of failing a check." },
        { label: "Scope", impact: "positive", detail: "Change is confined to one optional pipeline step." },
      ],
      positives: ["Sandbox execution now produces an explicit validation check instead of a log line."],
      nextSteps: ["Wait for the remaining specialists to finish before merging.", "Verify the new check appears in the remediation job detail."],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "Anthropic",
      model: "claude-sonnet-4-5",
    },
    specialistOverrides: {
      security: { status: "completed", summary: "No security issues in the sandbox execution step.", confidence: 0.81 },
      correctness: { status: "completed", summary: "Sandbox check is wired correctly for the success path.", confidence: 0.79 },
      reliability: { status: "running" },
      performance: { status: "queued" },
      testing: { status: "queued" },
    },
  },

  // -----------------------------------------------------------------------
  // PR #473 — draft, review skipped
  // -----------------------------------------------------------------------
  {
    id: "pr-473",
    number: 473,
    title: "feat(repository-intel): expose cache eviction in index stats",
    description:
      "Surfaces removed cache entries through the existing IndexCacheStats contract instead of a private counter. Draft while the CLI report format is finalized.",
    ...FORGEIQ,
    author: maya,
    headBranch: "feat/cache-metrics",
    baseBranch: "main",
    headSha: "0a1b2c3d4e5f60718293a4b5c6d7e8f901234567",
    baseSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    state: "draft",
    createdAtMin: 75,
    updatedMin: 40,
    lastActivityMin: 40,
    ciStatus: "passing",
    reviewStatus: "skipped",
    risk: "low",
    riskScore: 12,
    commits: 2,
    labels: ["repository-intel", "draft"],
    files: [
      {
        path: "packages/repository-intel/src/index-cache.ts",
        summary: "Reports evicted entries in IndexCacheStats.",
        diff: `@@ -40,7 +40,14 @@ export class IndexCache {
   stats(): IndexCacheStats {
-    return { enabled: this.enabled, cachePath: this.cachePath, scannedFiles: this.scanned, cacheHits: this.hits, cacheMisses: this.misses, removedEntries: 0 };
+    return {
+      enabled: this.enabled,
+      cachePath: this.cachePath,
+      scannedFiles: this.scanned,
+      cacheHits: this.hits,
+      cacheMisses: this.misses,
+      removedEntries: this.evicted
+    };
   }
`,
      },
    ],
    findings: [],
    run: {
      status: "skipped",
      startedMin: 39,
      durationMs: 40,
      confidence: 0,
      summary:
        "AI review skipped: review policy excludes draft pull requests. Deterministic rules reported no findings. Mark the PR ready to run all five specialists.",
      areas: ["packages/repository-intel"],
      blastRadius: "Low — reporting only; no indexing behaviour changes.",
      riskNotes: ["No AI specialists ran because this is a draft pull request."],
      mergeRationale:
        "Low risk based on metadata and deterministic rules. AI review is deferred until the PR is marked ready.",
      factors: [
        { label: "Draft pull request", impact: "neutral", detail: "Policy skips AI specialists for drafts." },
        { label: "Scope", impact: "positive", detail: "Single getter change in the index cache." },
      ],
      positives: ["Cache eviction is now reported through the existing IndexCacheStats contract."],
      nextSteps: ["Mark the PR ready for review to run all five specialists."],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "OpenAI",
      model: "gpt-5-mini",
    },
  },

  // -----------------------------------------------------------------------
  // PR #470 — clean dependency bump
  // -----------------------------------------------------------------------
  {
    id: "pr-470",
    number: 470,
    title: "chore(deps): bump undici from 6.19.2 to 6.21.0",
    description:
      "Bumps undici in @forgeiq/github to the 6.21.0 patch release, which includes the request-smuggling fix. Lockfile regenerated with pnpm install.",
    ...FORGEIQ,
    author: dependabot,
    headBranch: "dependabot/npm_and_yarn/undici-6.21.0",
    baseBranch: "main",
    headSha: "b7c8d9e0f1a2b3c4d5e6f708192a3b4c5d6e7f809",
    baseSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    state: "open",
    createdAtMin: 190,
    updatedMin: 90,
    lastActivityMin: 88,
    ciStatus: "passing",
    reviewStatus: "completed",
    risk: "low",
    riskScore: 14,
    commits: 1,
    labels: ["dependencies", "security"],
    files: [
      {
        path: "packages/github/package.json",
        summary: "Patch-level bump of undici.",
        diff: `@@ -8,7 +8,7 @@
   "dependencies": {
     "@forgeiq/contracts": "workspace:*",
-    "undici": "6.19.2",
+    "undici": "6.21.0",
     "pg": "^8.16.3"
   }
`,
      },
    ],
    findings: [],
    run: {
      startedMin: 92,
      durationMs: 8420,
      confidence: 0.97,
      summary:
        "Dependency-only change: bumps undici from 6.19.2 to 6.21.0 to pick up the request-smuggling fix. No manifest structure changes beyond the version range and no source paths are touched.",
      areas: ["packages/github", "dependency manifest"],
      blastRadius:
        "Low — the GitHub HTTP client is the only consumer. Dependency-scope verification confirmed the changed package is declared in this workspace package.",
      riskNotes: [],
      mergeRationale:
        "Low risk: single patch-level bump inside the same major with a regenerated lockfile. No findings from deterministic rules or AI specialists.",
      factors: [
        { label: "Dependency scope", impact: "positive", detail: "undici is a declared dependency of @forgeiq/github and stays within the 6.x major." },
        { label: "Code paths", impact: "positive", detail: "No source files changed; only the manifest version range." },
        { label: "Test signal", impact: "neutral", detail: "No test files changed; CI ran the existing suite for packages/github." },
      ],
      positives: [
        "Upgrade stays within the same major version and resolves a known advisory.",
        "Deterministic rules and all five specialists found no issues.",
      ],
      nextSteps: ["Merge once CI confirms the regenerated lockfile installs cleanly."],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "OpenAI",
      model: "gpt-5-mini",
    },
  },

  // -----------------------------------------------------------------------
  // PR #128 — gateway-edge critical
  // -----------------------------------------------------------------------
  {
    id: "pr-128",
    number: 128,
    title: "fix(router): cap retry storm on provider 429 responses",
    description:
      "Adds an in-flight retry counter and Redis counter to bound provider retries during 429 storms. Exhausted attempts return a typed RetryError instead of a generic 500.",
    ...GATEWAY,
    author: sam,
    headBranch: "fix/retry-storm-cap",
    baseBranch: "main",
    headSha: "a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0",
    baseSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    state: "open",
    createdAtMin: 240,
    updatedMin: 14,
    lastActivityMin: 10,
    ciStatus: "failing",
    reviewStatus: "completed",
    risk: "critical",
    riskScore: 87,
    commits: 5,
    labels: ["gateway", "reliability", "ci-failing"],
    files: [
      {
        path: "crates/router/src/retry.rs",
        summary: "Adds retry cap, in-flight counter, Redis counter, and linear backoff.",
        diff: `@@ -60,10 +60,30 @@ impl RetryController {
     pub async fn acquire(&self, provider: &str) -> Result<Permit<'_>, RetryError> {
         let permit = self.semaphore.acquire().await?;
+        if self.attempts.load(Ordering::Relaxed) >= self.max_attempts {
+            return Err(RetryError::Exhausted);
+        }
+        self.attempts.fetch_add(1, Ordering::Relaxed);
+        let key = format!("retry:{}:{}", provider, self.request_id);
+        self.redis.incr(&key).await?;
         Ok(permit)
     }
+
+    pub async fn release(&self, timed_out: bool) {
+        if timed_out {
+            self.attempts.fetch_sub(1, Ordering::Relaxed);
+        }
+    }
 
     pub async fn backoff(&self) {
-        tokio::time::sleep(Duration::from_millis(50)).await;
+        let delay = Duration::from_millis(50 * self.attempts.load(Ordering::Relaxed) as u64);
+        tokio::time::sleep(delay).await;
     }
 }
@@ -92,14 +112,26 @@ impl RetryController {
-            Err(_) => return Err(RetryError::Timeout),
+            Err(_) => {
+                self.release(true).await;
+                self.metrics.record_timeout(provider);
+                return Err(RetryError::Timeout);
+            }
         }?;
         match self.dispatch(provider, &permit).await {
             Ok(response) => Ok(response),
-            Err(err) => Err(err.into()),
+            Err(err) => {
+                self.release(true).await;
+                Err(err.into())
+            }
         }
     }
 `,
      },
      {
        path: "crates/router/tests/retry.rs",
        summary: "Adds retry cap and release tests.",
        diff: `@@ -1,3 +1,21 @@
+use gateway_router::{RetryController, RetryError};
+
+#[tokio::test]
+async fn caps_retries_at_max_attempts() {
+    let controller = RetryController::test(2);
+    assert!(controller.acquire("openai").await.is_ok());
+    assert!(controller.acquire("openai").await.is_ok());
+    assert!(matches!(controller.acquire("openai").await, Err(RetryError::Exhausted)));
+}
+
+#[tokio::test]
+async fn releases_permit_on_timeout() {
+    let controller = RetryController::test(1);
+    controller.release(true).await;
+    assert_eq!(controller.in_flight(), 0);
+}
+`,
      },
    ],
    findings: [
      {
        id: "f-128-1",
        ruleId: "reliability/counter-underflow-on-release",
        title: "Release path can underflow the in-flight retry counter",
        severity: "critical",
        confidence: 0.9,
        category: "reliability",
        path: "crates/router/src/retry.rs",
        anchor: "self.attempts.fetch_sub(1, Ordering::Relaxed);",
        evidence: `pub async fn release(&self, timed_out: bool) {
    if timed_out {
        self.attempts.fetch_sub(1, Ordering::Relaxed);
    }
}`,
        message:
          "release() decrements the unsigned attempts counter unconditionally whenever timed_out is true, and it is called from both the timeout arm and the dispatch-error arm. A request that times out inside dispatch triggers both releases for a single acquire, wrapping the AtomicUsize to usize::MAX and disabling the retry cap for every subsequent request on this controller.",
        whyItMatters:
          "The retry cap is the only protection against a 429 storm. After one double release the controller never reaches max_attempts again, so retries become effectively unbounded and amplify provider throttling for all tenants.",
        recommendation:
          "Make release idempotent and bound to the acquire: move the decrement into a Drop guard on Permit, or use a checked decrement that only fires once per successful acquire. Never pass a boolean that callers can set on error paths.",
        suggestedPatch: `pub async fn release(&self, permit: Permit<'_>) {
    if permit.is_retry() {
        let previous = self.attempts.fetch_update(Ordering::AcqRel, Ordering::Relaxed, |n| n.checked_sub(1)).ok();
        debug_assert!(previous.is_some(), "retry permit released twice");
    }
    drop(permit);
}`,
      },
      {
        id: "f-128-2",
        ruleId: "reliability/backoff-ignores-retry-after",
        title: "429 backoff ignores Retry-After and scales with shared retry state",
        severity: "high",
        confidence: 0.87,
        category: "reliability",
        path: "crates/router/src/retry.rs",
        anchor: "let delay = Duration::from_millis(50 * self.attempts.load(Ordering::Relaxed) as u64);",
        evidence: "let delay = Duration::from_millis(50 * self.attempts.load(Ordering::Relaxed) as u64);",
        message:
          "Backoff is derived from the controller-wide in-flight counter and ignores the provider's Retry-After header. A provider asking for 30 seconds is retried after 50 ms per in-flight request, and load from one tenant increases delays for every other tenant.",
        whyItMatters:
          "Retrying before Retry-After keeps the client inside the provider's rate-limit window and is the direct cause of retry storms; sharing the counter couples unrelated tenants' latency.",
        recommendation:
          "Read Retry-After (seconds or HTTP date), clamp it to a gateway maximum, add jitter, and track attempt count per request rather than globally. Budget the delay against the request deadline.",
        suggestedPatch: `let retry_after = response.headers().get("retry-after").and_then(parse_retry_after);
let delay = retry_after.unwrap_or_else(|| self.base_backoff * 2u32.pow(attempt));
tokio::time::sleep(clamp(delay, Duration::from_millis(50), self.max_backoff)).await;`,
      },
      {
        id: "f-128-3",
        ruleId: "security/unvalidated-redis-key-segment",
        title: "Provider name is interpolated into a Redis key without validation",
        severity: "medium",
        confidence: 0.76,
        category: "security",
        path: "crates/router/src/retry.rs",
        anchor: 'let key = format!("retry:{}:{}", provider, self.request_id);',
        evidence: 'let key = format!("retry:{}:{}", provider, self.request_id);',
        message:
          "provider comes from the route's x-gateway-provider header and is concatenated into the Redis key. Any value is accepted, so callers can create unbounded keys (for example with a very long provider string or colons) and collide with other key namespaces.",
        whyItMatters:
          "Unbounded keys turn a retry guard into a memory exhaustion vector against the shared Redis instance, and colon-delimited segments can collide with other features that use the same prefix.",
        recommendation:
          "Validate provider against the configured provider allowlist before dispatch and namespace the key by tenant: retry:{tenant_id}:{provider}:{request_id}. Reject unknown providers with a typed error.",
        suggestedPatch: `let provider = self.providers.resolve(&header_provider).ok_or(RetryError::UnknownProvider)?;
let key = format!("retry:{}:{}:{}", tenant_id, provider.name(), self.request_id);`,
      },
      {
        id: "f-128-4",
        ruleId: "testing/release-test-starts-at-zero",
        title: "Timeout release test starts from a zero counter",
        severity: "low",
        confidence: 0.7,
        category: "testing",
        path: "crates/router/tests/retry.rs",
        anchor: "controller.release(true).await;",
        evidence: `let controller = RetryController::test(1);
controller.release(true).await;
assert_eq!(controller.in_flight(), 0);`,
        message:
          "The release test calls release(true) without a matching acquire. In debug builds the unchecked decrement on zero panics; in release builds it wraps and the assertion still passes because in_flight reads the wrapped value. The test therefore hides the underflow rather than covering the acquire/release pairing.",
        whyItMatters:
          "This is the test meant to protect the critical finding above, and it passes for the wrong reason.",
        recommendation:
          "Acquire first, then release twice for the same request and assert the counter stays at zero. Add a debug_assert or checked decrement so double release is a test failure.",
        suggestedPatch: `#[tokio::test]
async fn release_is_idempotent_for_a_single_acquire() {
    let controller = RetryController::test(1);
    let permit = controller.acquire("openai").await.unwrap();
    controller.release(permit).await;
    assert_eq!(controller.in_flight(), 0);
}`,
      },
    ],
    run: {
      startedMin: 36,
      durationMs: 21460,
      confidence: 0.84,
      summary:
        "Introduces a retry cap for provider 429 storms. The cap is currently unsafe: the release path can underflow the unsigned in-flight counter and disable the limit, backoff ignores Retry-After, and CI is failing on the new router tests. Do not merge until the counter is guard-managed.",
      areas: ["crates/router", "Redis retry state", "gateway hot path"],
      blastRadius:
        "High — retry control sits on the hot path for every gateway request and the counter is shared by all tenants on a controller.",
      riskNotes: [
        "Unsigned counter underflow disables the retry cap until the process restarts.",
        "Redis keys are built from a caller-controlled provider header.",
        "CI is failing on crates/router tests.",
      ],
      mergeRationale:
        "Critical reliability finding blocks merge. The new tests pass by coincidence and CI is red on the crate.",
      factors: [
        { label: "Retry cap integrity", impact: "negative", detail: "Critical: double release wraps the in-flight counter and disables the cap." },
        { label: "Rate-limit compliance", impact: "negative", detail: "Backoff ignores Retry-After and scales with global state." },
        { label: "CI status", impact: "negative", detail: "Router tests are failing on this branch." },
        { label: "Error contract", impact: "positive", detail: "Exhausted attempts now return a typed RetryError." },
      ],
      positives: [
        "Exhausted retry attempts return a typed RetryError instead of a generic 500.",
        "Retry attempts are tracked per controller rather than per connection.",
      ],
      nextSteps: [
        "Make release idempotent with an RAII guard and a checked decrement.",
        "Honor Retry-After with clamping and jitter, and track attempts per request.",
        "Validate provider names before building Redis keys.",
        "Fix (or remove) the timeout release test before merging.",
      ],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "Anthropic",
      model: "claude-sonnet-4-5",
    },
    specialistOverrides: {
      reliability: { summary: "Critical underflow in the release path, plus a 429 backoff that ignores Retry-After." },
      security: { summary: "Redis key is built from an unvalidated provider header." },
      testing: { summary: "Timeout release test starts from zero and masks the underflow." },
      correctness: { summary: "No correctness issues beyond the backoff calculation." },
      performance: { summary: "No hot-path performance regressions detected." },
    },
  },

  // -----------------------------------------------------------------------
  // PR #126 — gateway-edge streaming
  // -----------------------------------------------------------------------
  {
    id: "pr-126",
    number: 126,
    title: "feat(providers): stream tool-call deltas from OpenAI-compatible gateways",
    description:
      "Accumulates streamed tool-call fragments from OpenAI-compatible gateways so the gateway can return complete tool calls without buffering the whole response.",
    ...GATEWAY,
    author: priya,
    headBranch: "feat/stream-tool-deltas",
    baseBranch: "main",
    headSha: "f1e2d3c4b5a69788796a5b4c3d2e1f0a9b8c7d6e",
    baseSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    state: "open",
    createdAtMin: 700,
    updatedMin: 60,
    lastActivityMin: 55,
    ciStatus: "passing",
    reviewStatus: "completed",
    risk: "high",
    riskScore: 64,
    commits: 3,
    labels: ["providers", "streaming"],
    files: [
      {
        path: "crates/providers/src/openai_compat.rs",
        summary: "Accumulates streamed tool-call deltas into complete calls.",
        diff: `@@ -108,10 +108,26 @@ pub async fn stream_tool_calls(
-    while let Some(chunk) = stream.next().await {
-        let chunk = chunk?;
-        let delta: ToolDelta = serde_json::from_slice(&chunk)?;
-        accumulated.push(delta);
-    }
+    while let Some(chunk) = stream.next().await {
+        let chunk = chunk?;
+        if chunk.is_empty() {
+            continue;
+        }
+        let delta = serde_json::from_slice::<ToolDelta>(&chunk)
+            .map_err(|err| ProviderError::InvalidChunk(err.to_string()))?;
+        if let Some(call) = delta.choices.first().and_then(|choice| choice.delta.tool_calls.first()) {
+            let slot = &mut accumulated[call.index];
+            slot.name.push_str(&call.function.name);
+            slot.arguments.push_str(&call.function.arguments);
+        }
+    }
+
+    Ok(accumulated)`,
      },
      {
        path: "crates/providers/src/error.rs",
        summary: "Maps provider errors to HTTP response bodies.",
        diff: `@@ -18,6 +18,14 @@ pub enum ProviderError {
     InvalidChunk(String),
     Upstream(String),
 }
+
+impl ProviderError {
+    pub fn to_http_body(&self) -> String {
+        match self {
+            ProviderError::Upstream(body) => body.clone(),
+            other => other.to_string(),
+        }
+    }
+}
`,
      },
    ],
    findings: [
      {
        id: "f-126-1",
        ruleId: "correctness/unchecked-tool-call-index",
        title: "Tool-call fragments are indexed into the accumulator without bounds checks",
        severity: "high",
        confidence: 0.86,
        category: "correctness",
        path: "crates/providers/src/openai_compat.rs",
        anchor: "let slot = &mut accumulated[call.index];",
        evidence: `if let Some(call) = delta.choices.first().and_then(|choice| choice.delta.tool_calls.first()) {
    let slot = &mut accumulated[call.index];
    slot.name.push_str(&call.function.name);
    slot.arguments.push_str(&call.function.arguments);
}`,
        message:
          "call.index comes from the upstream stream and is used to index a Vec directly. A sparse index (for example the first fragment carries index 1) or an out-of-range index panics the connection task. Function names are also appended on every fragment, so providers that repeat the name duplicate it.",
        whyItMatters:
          "A malformed or adversarial upstream response crashes the streaming task instead of returning a provider error, and duplicated names produce tool calls that fail schema validation downstream.",
        recommendation:
          "Store fragments in a map keyed by index, validate index against a configured maximum, return ProviderError::InvalidChunk for unknown indexes, and set name only when the field is empty (or when the provider marks it as a delta).",
        suggestedPatch: `let index = call.index as usize;
if index >= MAX_TOOL_CALLS {
    return Err(ProviderError::InvalidChunk(format!("tool call index {index} out of range")));
}
let slot = accumulated.entry(index).or_default();
if slot.name.is_empty() {
    slot.name.push_str(&call.function.name);
}
slot.arguments.push_str(&call.function.arguments);`,
      },
      {
        id: "f-126-2",
        ruleId: "security/raw-upstream-error-body",
        title: "Raw upstream error bodies are returned to gateway clients",
        severity: "high",
        confidence: 0.82,
        category: "security",
        path: "crates/providers/src/error.rs",
        anchor: "ProviderError::Upstream(body) => body.clone(),",
        evidence: `match self {
    ProviderError::Upstream(body) => body.clone(),
    other => other.to_string(),
}`,
        message:
          "to_http_body returns the upstream provider's error body verbatim. Those bodies include provider account identifiers, organization IDs, request IDs, quota state, and sometimes echoed prompt fragments.",
        whyItMatters:
          "Gateway clients are downstream tenants. Leaking provider account metadata across tenants breaks isolation and can expose fragments of other users' prompts echoed in provider errors.",
        recommendation:
          "Map provider errors to a small set of gateway error codes and messages. Log the sanitized upstream body server-side with the request id, never in the response.",
        suggestedPatch: `impl ProviderError {
    pub fn to_http_body(&self) -> String {
        match self {
            ProviderError::Upstream(_) => "upstream provider error (see gateway request id)".to_string(),
            other => other.to_user_message(),
        }
    }
}`,
      },
      {
        id: "f-126-3",
        ruleId: "correctness/stream-termination-unchecked",
        title: "Stream termination is not checked before returning partial tool calls",
        severity: "medium",
        confidence: 0.75,
        category: "correctness",
        path: "crates/providers/src/openai_compat.rs",
        anchor: "while let Some(chunk) = stream.next().await {",
        evidence: "while let Some(chunk) = stream.next().await {",
        message:
          "The loop returns Ok(accumulated) whenever the stream ends, regardless of finish_reason. If the connection drops mid-stream, partial argument JSON is returned as a complete tool call.",
        whyItMatters:
          "Callers execute tool calls from this function. Truncated JSON arguments either fail at execution time or, worse, parse to a valid but incomplete command.",
        recommendation:
          "Track finish_reason from the stream and require tool_calls (or stop) before returning Ok. Return a typed IncompleteStream error when the stream closes early.",
        suggestedPatch: `let mut finish_reason: Option<String> = None;
while let Some(chunk) = stream.next().await {
    let chunk = chunk?;
    // ...
    if let Some(reason) = delta.choices.first().and_then(|choice| choice.finish_reason.clone()) {
        finish_reason = Some(reason);
    }
}
if finish_reason.as_deref() != Some("tool_calls") {
    return Err(ProviderError::InvalidChunk("stream ended before finish_reason".into()));
}
Ok(accumulated)`,
      },
    ],
    run: {
      startedMin: 58,
      durationMs: 16800,
      confidence: 0.85,
      summary:
        "Streams and accumulates tool-call deltas from OpenAI-compatible gateways. The happy path works, but accumulator indexing trusts upstream values, raw upstream error bodies are forwarded to tenants, and stream truncation is returned as a complete call.",
      areas: ["crates/providers", "gateway streaming"],
      blastRadius: "High — all OpenAI-compatible streaming tool calls pass through this function.",
      riskNotes: [
        "Upstream-controlled index is used for unchecked Vec indexing.",
        "Provider error bodies are exposed to gateway clients.",
      ],
      mergeRationale:
        "High risk: the streaming path can panic on malformed deltas, leaks upstream error detail to tenants, and returns partial arguments as complete.",
      factors: [
        { label: "Input validation", impact: "negative", detail: "Upstream index is trusted for Vec indexing and names are duplicated." },
        { label: "Tenant isolation", impact: "negative", detail: "Raw provider error bodies are forwarded to clients." },
        { label: "Happy path", impact: "positive", detail: "Standard multi-fragment tool calls accumulate correctly." },
      ],
      positives: [
        "Empty keep-alive chunks are skipped before parsing.",
        "Invalid JSON frames map to a typed ProviderError instead of panicking.",
      ],
      nextSteps: [
        "Replace direct indexing with a map and validate indexes.",
        "Sanitize upstream error bodies before returning them.",
        "Require finish_reason before returning accumulated tool calls.",
      ],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "OpenAI",
      model: "gpt-5-mini",
    },
    specialistOverrides: {
      correctness: { summary: "Unchecked tool-call index and missing finish_reason verification." },
      security: { summary: "Upstream error bodies leak provider account detail to tenants." },
      reliability: { summary: "Mid-stream disconnects return partial tool calls as complete." },
    },
  },

  // -----------------------------------------------------------------------
  // PR #121 — merged
  // -----------------------------------------------------------------------
  {
    id: "pr-121",
    number: 121,
    title: "perf(budget): precompute token estimates before dispatch",
    description:
      "Normalizes message content before estimating tokens so structured content arrays do not crash the estimator.",
    ...GATEWAY,
    author: sam,
    headBranch: "perf/budget-token-estimates",
    baseBranch: "main",
    headSha: "c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0",
    baseSha: "12ab34cd56ef78ab90cd12ef34ab56cd78ef90ab",
    state: "merged",
    createdAtMin: 4200,
    updatedMin: 2110,
    lastActivityMin: 2110,
    mergedAtMin: 2100,
    ciStatus: "passing",
    reviewStatus: "completed",
    risk: "low",
    riskScore: 18,
    commits: 2,
    labels: ["budget", "performance", "merged"],
    files: [
      {
        path: "packages/budget/src/budget.ts",
        summary: "Handles structured message content in token estimation.",
        diff: `@@ -20,6 +20,14 @@ export interface TokenEstimate {
 export function estimateTokens(messages: ChatMessage[]): number {
-  return Math.round(messages.reduce((total, message) => total + message.content.length / 4, 0));
+  return Math.ceil(
+    messages.reduce((total, message) => {
+      const content =
+        typeof message.content === "string" ? message.content : JSON.stringify(message.content);
+      return total + content.length / 4;
+    }, 0)
+  );
 }
`,
      },
    ],
    findings: [
      {
        id: "f-121-1",
        ruleId: "correctness/multimodal-token-estimate",
        title: "Multimodal message parts are estimated as JSON text",
        severity: "low",
        confidence: 0.72,
        category: "correctness",
        path: "packages/budget/src/budget.ts",
        anchor: "typeof message.content === \"string\" ? message.content : JSON.stringify(message.content);",
        evidence: `const content =
  typeof message.content === "string" ? message.content : JSON.stringify(message.content);`,
        message:
          "Structured content parts are serialized to JSON and divided by four. Image or audio parts become URL strings and metadata, which massively underestimates their token cost.",
        whyItMatters:
          "Budgets computed with this estimate allow vision requests to overrun the configured token ceiling and unexpected provider spend.",
        recommendation:
          "Estimate per part type using provider image-token rules, or reject non-text parts from this helper until multimodal budgets are supported.",
        suggestedPatch: `const content = typeof message.content === "string"
  ? message.content
  : message.content
      .map((part) => (part.type === "text" ? part.text : estimateMediaTokens(part)))
      .reduce((total, part) => total + part, 0);`,
      },
    ],
    run: {
      startedMin: 2130,
      durationMs: 13240,
      confidence: 0.9,
      summary:
        "Normalizes message content so array-structured content no longer throws in the estimator. One low-severity finding: multimodal parts are estimated as JSON text, which underestimates image tokens. Safe to merge; follow up with provider-aware part estimation.",
      areas: ["packages/budget"],
      blastRadius: "Low — only the pre-dispatch token estimate changes; the hard provider ceiling is unchanged.",
      riskNotes: ["Vision requests can be under-estimated until part-aware pricing lands."],
      mergeRationale:
        "Low risk: fixes a crash for structured content and keeps the existing text heuristic. The multimodal gap was known before merge.",
      factors: [
        { label: "Text estimation", impact: "positive", detail: "Text and structured text parts now estimate consistently and never throw." },
        { label: "Multimodal accuracy", impact: "negative", detail: "Image/audio parts are counted as JSON length." },
        { label: "Scope", impact: "positive", detail: "Single pure function with existing tests." },
      ],
      positives: [
        "Estimator no longer throws when message content is an array of parts.",
        "Rounding is now conservative (Math.ceil) instead of rounding down.",
      ],
      nextSteps: ["Follow up with provider-aware token estimates for image and audio parts."],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "Google",
      model: "gemini-2.5-pro",
    },
  },

  // -----------------------------------------------------------------------
  // PR #64 — alert-ingest
  // -----------------------------------------------------------------------
  {
    id: "pr-64",
    number: 64,
    title: "feat(sync): ingest GitHub secret scanning alerts with validity mapping",
    description:
      "Maps GitHub secret scanning alerts into normalized SecurityFinding records, using provider validity (active/inactive) to set confidence.",
    ...INGEST,
    author: diego,
    headBranch: "feat/secret-scanning-alerts",
    baseBranch: "main",
    headSha: "2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e",
    baseSha: "5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e",
    state: "open",
    createdAtMin: 330,
    updatedMin: 100,
    lastActivityMin: 95,
    ciStatus: "passing",
    reviewStatus: "completed",
    risk: "medium",
    riskScore: 46,
    commits: 2,
    labels: ["security", "secret-scanning"],
    files: [
      {
        path: "packages/security/src/github-alerts.ts",
        summary: "Adds secret scanning alert mapping.",
        diff: `@@ -214,9 +214,31 @@ export function mapSecretScanningAlert(alert: GitHubSecretScanningAlert): SecurityFinding {
+  const validity = alert.secret_scanning.validity;
+  const confidence = validity === "active" ? 0.95 : validity === "inactive" ? 0.4 : 0.7;
+  return {
+    id: alert.number.toString(),
+    fingerprint: computeSecurityFindingFingerprint({
+      repository: repository.full_name,
+      provider: "github:secret-scanning",
+      alertId: String(alert.number)
+    }),
+    repository: repository.full_name,
+    commitSha: alert.secret_scanning.first_location_detected?.commit_sha ?? null,
+    category: "secret",
+    source: {
+      provider: "github:secret-scanning",
+      alertId: String(alert.number),
+      externalUrl: alert.html_url
+    },
+    severity: "high",
+    confidence,
+    title: alert.secret_scanning.secret_type_display_name,
+    description: "A " + alert.secret_scanning.secret_type_display_name + " was detected in the repository.",
+    location: { path: alert.secret_scanning.location_details?.path },
+    evidence: { references: [alert.secret_scanning.secret ?? ""] },
+    status: "open",
+    payload: alert,
+    createdAt: alert.created_at,
+    updatedAt: alert.updated_at,
+    lastSeenAt: alert.updated_at
+  };
 }`,
      },
    ],
    findings: [
      {
        id: "f-64-1",
        ruleId: "security/secret-material-in-finding",
        title: "Secret value is copied into finding evidence",
        severity: "high",
        confidence: 0.92,
        category: "security",
        path: "packages/security/src/github-alerts.ts",
        anchor: 'evidence: { references: [alert.secret_scanning.secret ?? ""] },',
        evidence: `evidence: { references: [alert.secret_scanning.secret ?? ""] },
status: "open",
payload: alert,`,
        message:
          "The raw secret from the provider payload is stored in evidence.references, and the full provider payload is preserved as well. Findings are written to Postgres, exported in JSON reports, shipped to the dashboard, and may be sent to AI providers. A single sync would copy secret material into all of those sinks.",
        whyItMatters:
          "ForgeIQ's disclosure policy says secret findings recommend revocation and never store replacement secrets. Persisting the live credential turns the findings store into a secondary secret leak, and AI review prompts could transmit it to a model provider.",
        recommendation:
          "Never store the secret value. Store provider metadata only (secret type, validity, resolved URL, commit sha) and a masked fingerprint (for example first 4 characters) if an operator needs to identify it. Strip the secret field from the preserved payload before upsert.",
        suggestedPatch: `evidence: {
  ruleId: alert.secret_scanning.secret_type,
  references: alert.secret_scanning.resolution_url ? [alert.secret_scanning.resolution_url] : []
},
payload: redactSecretScanningPayload(alert),`,
      },
      {
        id: "f-64-2",
        ruleId: "correctness/empty-secret-location",
        title: "Location object is emitted even when the alert reports no path",
        severity: "medium",
        confidence: 0.77,
        category: "correctness",
        path: "packages/security/src/github-alerts.ts",
        anchor: "location: { path: alert.secret_scanning.location_details?.path },",
        evidence: "location: { path: alert.secret_scanning.location_details?.path },",
        message:
          "Optional chaining on location_details yields { path: undefined } when GitHub omits the path. Finding assertions and the detail drawer expect either a complete location or no location at all, so the drawer renders a blank file row and the fingerprint fallback treats the path as present.",
        whyItMatters:
          "Secret scanning alerts frequently omit location_details for older alerts. Those records render misleading empty locations and can break evidence-based validation that keys on path.",
        recommendation:
          "Fall back to secret_scanning.first_location_detected?.path, and omit the location property entirely when neither is available.",
        suggestedPatch: `const path = alert.secret_scanning.location_details?.path ?? alert.secret_scanning.first_location_detected?.path;
// ...
...(path ? { location: { path } } : {}),`,
      },
    ],
    run: {
      startedMin: 98,
      durationMs: 11500,
      confidence: 0.84,
      summary:
        "Adds secret scanning alert ingestion with validity-based confidence. The mapping is clear, but the raw secret value is persisted in evidence (and the payload), and alerts without a path produce an empty location object.",
      areas: ["packages/security", "GitHub alert ingestion"],
      blastRadius: "Medium — every synced secret scanning alert flows into the findings store and dashboard.",
      riskNotes: [
        "Raw secret material would be persisted and fanned out to reports and AI prompts.",
        "Location handling assumes GitHub always reports a path.",
      ],
      mergeRationale:
        "Medium risk: the ingestion path works, but persisting secret material violates the security policy and must be fixed before merge.",
      factors: [
        { label: "Secret handling", impact: "negative", detail: "High finding: raw secret stored in evidence and payload." },
        { label: "Location accuracy", impact: "negative", detail: "Empty location object for alerts without path detail." },
        { label: "Fingerprint stability", impact: "positive", detail: "Fingerprint uses repository + provider + alertId, stable across syncs." },
      ],
      positives: [
        "Validity → confidence mapping matches the documented SEC-005 behavior.",
        "Fingerprint is stable across repeated syncs.",
      ],
      nextSteps: [
        "Remove the secret value from evidence and redact the preserved payload.",
        "Omit location when no path is reported, or fall back to first_location_detected.",
      ],
      deterministicRules: { ran: 9, findings: 0 },
      modelProvider: "Anthropic",
      model: "claude-sonnet-4-5",
    },
    specialistOverrides: {
      security: { summary: "Raw secret value is persisted in finding evidence and the provider payload." },
      correctness: { summary: "Empty location object emitted when GitHub omits the path." },
    },
  },

  // -----------------------------------------------------------------------
  // PR #33 — sandbox-runner
  // -----------------------------------------------------------------------
  {
    id: "pr-33",
    number: 33,
    title: "fix(executor): enforce workspace path traversal guard on collect",
    description:
      "Validates collected lockfile paths against the mounted workspace before reading them, so glob patterns cannot escape the patched checkout.",
    ...SANDBOX,
    author: lena,
    headBranch: "fix/collect-path-guard",
    baseBranch: "main",
    headSha: "3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d",
    baseSha: "77aa88bb99cc00dd11ee22ff33aa44bb55cc66dd",
    state: "open",
    createdAtMin: 380,
    updatedMin: 120,
    lastActivityMin: 116,
    ciStatus: "passing",
    reviewStatus: "completed",
    risk: "high",
    riskScore: 71,
    commits: 2,
    labels: ["sandbox", "security"],
    files: [
      {
        path: "internal/sandbox/collect.go",
        summary: "Adds lexical workspace containment check and reads matched files.",
        diff: `@@ -84,6 +84,26 @@ func (e *Executor) collectPaths(workspace string, patterns []string) ([]Collected, error) {
+	var collected []Collected
+	for _, pattern := range patterns {
+		matches, err := filepath.Glob(filepath.Join(workspace, pattern))
+		if err != nil {
+			return nil, err
+		}
+		for _, match := range matches {
+			rel, err := filepath.Rel(workspace, match)
+			if err != nil || strings.HasPrefix(rel, "..") {
+				continue
+			}
+			data, err := os.ReadFile(match)
+			if err != nil {
+				return nil, err
+			}
+			collected = append(collected, Collected{Path: rel, Data: data})
+		}
+	}
+	return collected, nil
`,
      },
    ],
    findings: [
      {
        id: "f-33-1",
        ruleId: "security/symlink-workspace-escape",
        title: "Symlinks can escape the workspace containment check",
        severity: "high",
        confidence: 0.9,
        category: "security",
        path: "internal/sandbox/collect.go",
        anchor: "rel, err := filepath.Rel(workspace, match)",
        evidence: `rel, err := filepath.Rel(workspace, match)
if err != nil || strings.HasPrefix(rel, "..") {
    continue
}
data, err := os.ReadFile(match)`,
        message:
          "filepath.Rel is a lexical comparison. A symlink inside the workspace (for example node_modules/.bin/pkg -> /etc/passwd, or a malicious package that creates a link before the collect step) resolves inside the workspace lexically but os.ReadFile follows it outside. The guard therefore only blocks ../ patterns, not link targets.",
        whyItMatters:
          "The collector runs on untrusted patched repositories. Reading arbitrary host files would let a malicious patch exfiltrate credentials from the runner container through the collected artifacts.",
        recommendation:
          "Resolve both sides with filepath.EvalSymlinks before comparing, require the resolved path to stay under the resolved workspace with a separator boundary, and reject any path whose Lstat shows a symlink component. Where possible open files with O_NOFOLLOW.",
        suggestedPatch: `root, err := filepath.EvalSymlinks(workspace)
if err != nil {
    return nil, err
}
info, err := os.Lstat(match)
if err != nil || info.Mode()&os.ModeSymlink != 0 {
    continue
}
resolved, err := filepath.EvalSymlinks(match)
if err != nil || !strings.HasPrefix(resolved, root+string(os.PathSeparator)) {
    continue
}
data, err := os.ReadFile(resolved)`,
      },
      {
        id: "f-33-2",
        ruleId: "reliability/unbounded-collect-read",
        title: "Collected files are read fully into memory without a size cap",
        severity: "medium",
        confidence: 0.79,
        category: "reliability",
        path: "internal/sandbox/collect.go",
        anchor: "data, err := os.ReadFile(match)",
        evidence: `data, err := os.ReadFile(match)
if err != nil {
    return nil, err
}
collected = append(collected, Collected{Path: rel, Data: data})`,
        message:
          "Every glob match is read into memory with no per-file or total byte limit. Lockfiles are exempt from the per-file cap in the pipeline, so a regenerated pnpm-lock.yaml or a generated artifact matched by the pattern can exhaust the runner's memory.",
        whyItMatters:
          "The sandbox runner enforces memory limits for executed code, but the collector process itself has no bound. One oversized match fails the validation for the whole sweep.",
        recommendation:
          "Stream each file with io.LimitReader, enforce a per-file cap and a total collection budget, and return a typed ErrCollectedTooLarge so the pipeline can record a failed check instead of retrying.",
        suggestedPatch: `const maxCollectedBytes = 8 << 20
f, err := os.Open(resolved)
if err != nil {
    return nil, err
}
data, err := io.ReadAll(io.LimitReader(f, maxCollectedFileBytes+1))
f.Close()
if err != nil || len(data) > maxCollectedFileBytes {
    return nil, ErrCollectedTooLarge{Path: rel}
}`,
      },
    ],
    run: {
      startedMin: 119,
      durationMs: 12100,
      confidence: 0.87,
      summary:
        "Adds a lexical containment check before collecting files from the patched workspace. The check blocks ../ traversal but not symlinks, and files are read without a size cap. Both issues sit directly on the remediation validation path.",
      areas: ["internal/sandbox", "artifact collection"],
      blastRadius: "Medium — the collector processes every patched workspace during remediation validation.",
      riskNotes: [
        "Lexical path check does not resolve symlinks.",
        "No size limit when reading collected files.",
      ],
      mergeRationale:
        "High risk: the containment guard is the security control for untrusted workspaces and can be bypassed with a symlink.",
      factors: [
        { label: "Containment", impact: "negative", detail: "Symlinks bypass filepath.Rel containment." },
        { label: "Resource bounds", impact: "negative", detail: "Unbounded reads into memory." },
        { label: "Traversal guard", impact: "positive", detail: "Direct ../ glob matches are rejected." },
      ],
      positives: [
        "Direct path traversal via ../ patterns is now rejected before reading.",
        "Relative paths are what get stored on the collected artifact.",
      ],
      nextSteps: [
        "Resolve symlinks with EvalSymlinks and re-verify containment.",
        "Add per-file and total byte limits to collection.",
      ],
      deterministicRules: { ran: 3, findings: 0 },
      modelProvider: "Anthropic",
      model: "claude-sonnet-4-5",
    },
    specialistOverrides: {
      security: { summary: "Lexical containment check is bypassable through workspace symlinks." },
      reliability: { summary: "Unbounded ReadFile calls can exhaust runner memory." },
    },
  },

  // -----------------------------------------------------------------------
  // PR #19 — infra-live, unsupported languages
  // -----------------------------------------------------------------------
  {
    id: "pr-19",
    number: 19,
    title: "chore(iam): scope deploy role to artifact bucket",
    description:
      "Replaces s3:* on * with PutObject/GetObject scoped to the artifacts bucket for the deployment role.",
    ...INFRA,
    author: sam,
    headBranch: "chore/iam-scope-deploy",
    baseBranch: "main",
    headSha: "8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6071",
    baseSha: "3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d",
    state: "open",
    createdAtMin: 480,
    updatedMin: 150,
    lastActivityMin: 146,
    ciStatus: "passing",
    reviewStatus: "skipped",
    risk: "low",
    riskScore: 22,
    commits: 1,
    labels: ["infra", "iam"],
    files: [
      {
        path: "infra/iam/deploy-role.tf",
        summary: "Narrows the deploy role S3 policy to two object actions on one bucket.",
        diff: `@@ -18,9 +18,15 @@ resource "aws_iam_role_policy" "deploy" {
   name = "forgeiq-deploy"
   role = aws_iam_role.deploy.id
   policy = jsonencode({
-    Statement = [{ Effect = "Allow", Action = "s3:*", Resource = "*" }]
+    Statement = [
+      {
+        Effect   = "Allow"
+        Action   = ["s3:PutObject", "s3:GetObject"]
+        Resource = "\${aws_s3_bucket.artifacts.arn}/*"
+      }
+    ]
   })
 }
`,
      },
    ],
    findings: [],
    run: {
      status: "skipped",
      startedMin: 149,
      durationMs: 30,
      confidence: 0,
      summary:
        "AI review not run: this repository contains only HCL, YAML, and Shell, which ForgeIQ's review engine does not analyze. No deterministic rules ran. The diff tightens the deploy role from s3:* to GetObject/PutObject on the artifacts bucket; review it manually or with your infrastructure policy tooling.",
      areas: ["infra/iam"],
      blastRadius:
        "Not analyzed — repository languages are not supported by the review engine. Risk assessment uses PR metadata only (1 file, infra/iam).",
      riskNotes: ["No automated review ran for this repository."],
      mergeRationale:
        "Low risk based on metadata only: one file, least-privilege change. No automated evidence was produced.",
      factors: [
        { label: "Automated review", impact: "neutral", detail: "HCL/YAML repositories are not analyzed by the review engine." },
        { label: "Least privilege", impact: "positive", detail: "Replaces s3:* on * with two object actions on the artifacts bucket." },
      ],
      positives: [],
      nextSteps: [
        "Review manually: verify the artifacts bucket ARN is the only resource the deploy role needs.",
        "Run your infrastructure policy checks (for example tfsec or OPA) before merge.",
      ],
      deterministicRules: { ran: 0, findings: 0 },
      modelProvider: "OpenAI",
      model: "gpt-5-mini",
    },
  },
];

export const reviewDetails = seeds.map(buildReviewDetail);
export const pullRequests = reviewDetails.map((detail) => detail.pullRequest);
export const reviewRunSummaries = reviewDetails.map(toReviewRunSummary);

export function findReviewDetail(prId: string): typeof reviewDetails[number] | undefined {
  return reviewDetails.find((detail) => detail.pullRequest.id === prId);
}
