import type {
  AiRuntimeConfig,
  AiUsageOverview,
  AuditAction,
  AuditEvent,
  ModelUsageRecord,
  NotificationItem,
  Organization,
  ProviderUsageSummary,
  SpecialistId,
  TeamInvitation,
  TeamMember,
} from "../types";
import { daysAgo, daysAhead, hoursAgo, hoursAhead, isoOnDay, lastDays, minutesAgo, stableHex } from "./utils";

export const demoOrganizations: Organization[] = [
  {
    id: "org-khulnasoft",
    name: "Khulnasoft",
    slug: "khulnasoft",
    plan: "Scale",
    initials: "KS",
    memberCount: 8,
    repositoryCount: 6,
    billingEmail: "platform@khulnasoft.dev",
    securityContact: "security@khulnasoft.dev",
    region: "us-east-1",
    createdAt: daysAgo(420),
    dataRetentionDays: 180,
    aiReviewOptIn: false,
  },
  {
    id: "org-latticeworks",
    name: "Lattice Works",
    slug: "latticeworks",
    plan: "Team",
    initials: "LW",
    memberCount: 4,
    repositoryCount: 0,
    billingEmail: "ops@latticeworks.io",
    securityContact: "security@latticeworks.io",
    region: "eu-west-1",
    createdAt: daysAgo(90),
    dataRetentionDays: 90,
    aiReviewOptIn: false,
  },
];

export const demoTeamMembers: TeamMember[] = [
  {
    id: "mem-1",
    name: "Maya Chen",
    email: "maya.chen@khulnasoft.dev",
    initials: "MC",
    role: "Owner",
    twoFactor: true,
    lastActiveAt: minutesAgo(6),
    joinedAt: daysAgo(420),
    repositories: "All repositories",
  },
  {
    id: "mem-2",
    name: "Arjun Patel",
    email: "arjun.patel@khulnasoft.dev",
    initials: "AP",
    role: "Admin",
    twoFactor: true,
    lastActiveAt: minutesAgo(14),
    joinedAt: daysAgo(360),
    repositories: "All repositories",
  },
  {
    id: "mem-3",
    name: "Lena Ortiz",
    email: "lena.ortiz@khulnasoft.dev",
    initials: "LO",
    role: "Maintainer",
    twoFactor: true,
    lastActiveAt: hoursAgo(2),
    joinedAt: daysAgo(300),
    repositories: "sandbox-runner, forgeiq",
  },
  {
    id: "mem-4",
    name: "Sam Okafor",
    email: "sam.okafor@khulnasoft.dev",
    initials: "SO",
    role: "Maintainer",
    twoFactor: true,
    lastActiveAt: minutesAgo(48),
    joinedAt: daysAgo(280),
    repositories: "gateway-edge, infra-live",
  },
  {
    id: "mem-5",
    name: "Priya Nair",
    email: "priya.nair@khulnasoft.dev",
    initials: "PN",
    role: "Member",
    twoFactor: true,
    lastActiveAt: hoursAgo(5),
    joinedAt: daysAgo(210),
    repositories: "gateway-edge, alert-ingest",
  },
  {
    id: "mem-6",
    name: "Diego Ramos",
    email: "diego.ramos@khulnasoft.dev",
    initials: "DR",
    role: "Member",
    twoFactor: false,
    lastActiveAt: hoursAgo(3),
    joinedAt: daysAgo(190),
    repositories: "alert-ingest, forgeiq",
  },
  {
    id: "mem-7",
    name: "Nora Hassan",
    email: "nora.hassan@khulnasoft.dev",
    initials: "NH",
    role: "Auditor",
    twoFactor: true,
    lastActiveAt: daysAgo(1),
    joinedAt: daysAgo(120),
    repositories: "Read-only · all repositories",
  },
  {
    id: "mem-8",
    name: "Ravi Kumar",
    email: "ravi.kumar@khulnasoft.dev",
    initials: "RK",
    role: "Member",
    twoFactor: false,
    lastActiveAt: daysAgo(4),
    joinedAt: daysAgo(60),
    repositories: "design-tokens",
  },
];

export const demoTeamInvitations: TeamInvitation[] = [
  {
    id: "inv-1",
    email: "taylor.ng@khulnasoft.dev",
    role: "Maintainer",
    invitedBy: "Arjun Patel",
    invitedAt: daysAgo(1),
    expiresAt: daysAhead(6),
    repositoryAccess: "gateway-edge, alert-ingest",
  },
  {
    id: "inv-2",
    email: "jordan.lee@khulnasoft.dev",
    role: "Member",
    invitedBy: "Maya Chen",
    invitedAt: daysAgo(4),
    expiresAt: daysAhead(3),
    repositoryAccess: "forgeiq",
  },
  {
    id: "inv-3",
    email: "contractor@northwind-labs.io",
    role: "Auditor",
    invitedBy: "Arjun Patel",
    invitedAt: daysAgo(6),
    expiresAt: hoursAhead(14),
    repositoryAccess: "Read-only · all repositories",
  },
];

export const aiRuntime: AiRuntimeConfig = {
  aiReviewOptIn: false,
  maxModelCalls: 15,
  requestTimeoutMs: 60000,
  maxRetries: 2,
  maxOutputTokens: 4000,
  maxInputTokens: 120000,
  structuredOutput: true,
  pricingConfigured: false,
};

const SPECIALIST_ROWS: {
  specialist: SpecialistId;
  provider: string;
  model: string;
  weight: number;
}[] = [
  { specialist: "security", provider: "Anthropic", model: "claude-sonnet-4-5", weight: 1.15 },
  { specialist: "correctness", provider: "OpenAI", model: "gpt-5-mini", weight: 1 },
  { specialist: "reliability", provider: "Anthropic", model: "claude-sonnet-4-5", weight: 1.08 },
  { specialist: "performance", provider: "Google", model: "gemini-2.5-flash", weight: 0.82 },
  { specialist: "testing", provider: "OpenAI", model: "gpt-5-mini", weight: 0.9 },
];

const USAGE_REPOS = [
  "khulnasoft-bot/forgeiq",
  "khulnasoft-bot/gateway-edge",
  "khulnasoft-bot/alert-ingest",
  "khulnasoft-bot/sandbox-runner",
];

const USAGE_PRS = [482, 479, 476, 470, 128, 126, 64, 33, 19, 121];

function buildModelUsage(): ModelUsageRecord[] {
  const records: ModelUsageRecord[] = [];
  for (let i = 0; i < 96; i += 1) {
    const row = SPECIALIST_ROWS[i % SPECIALIST_ROWS.length];
    if (!row) continue;
    const ageMinutes = 42 + i * 205;
    const inputTokens = Math.round((6800 + ((i * 137) % 5200)) * row.weight);
    const outputTokens = Math.round((340 + ((i * 53) % 420)) * row.weight);
    const latencyMs = Math.round(1800 + ((i * 211) % 3900) * (row.provider === "Google" ? 0.8 : 1));
    const pr = i % 11 === 9 ? null : USAGE_PRS[i % USAGE_PRS.length] ?? null;
    records.push({
      id: `call-${String(i + 1).padStart(3, "0")}`,
      at: minutesAgo(ageMinutes),
      provider: row.provider,
      model: row.model,
      specialist: row.specialist,
      repository: USAGE_REPOS[i % USAGE_REPOS.length] ?? USAGE_REPOS[0]!,
      pullRequestNumber: pr,
      inputTokens,
      outputTokens,
      latencyMs,
      requestId: `req_${stableHex(`usage-${i}`, 16)}`,
    });
  }
  return records.sort((a, b) => (a.at < b.at ? 1 : -1));
}

export const modelUsage: ModelUsageRecord[] = buildModelUsage();

export function buildAiUsageOverview(
  calls: ModelUsageRecord[] = modelUsage,
  runtime: AiRuntimeConfig = aiRuntime
): AiUsageOverview {
  const totalInput = calls.reduce((total, call) => total + call.inputTokens, 0);
  const totalOutput = calls.reduce((total, call) => total + call.outputTokens, 0);
  const avgLatency = calls.length > 0 ? Math.round(calls.reduce((total, call) => total + call.latencyMs, 0) / calls.length) : 0;

  const byDayMap = new Map<string, { inputTokens: number; outputTokens: number; calls: number }>();
  for (const day of lastDays(14)) {
    byDayMap.set(day, { inputTokens: 0, outputTokens: 0, calls: 0 });
  }
  for (const call of calls) {
    const key = call.at.slice(0, 10);
    const entry = byDayMap.get(key);
    if (!entry) continue;
    entry.inputTokens += call.inputTokens;
    entry.outputTokens += call.outputTokens;
    entry.calls += 1;
  }

  const providerMap = new Map<string, ProviderUsageSummary>();
  for (const call of calls) {
    const key = `${call.provider}::${call.model}`;
    const entry =
      providerMap.get(key) ??
      ({
        provider: call.provider,
        model: call.model,
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        avgLatencyMs: 0,
        errorRate: 0,
      } satisfies ProviderUsageSummary);
    entry.calls += 1;
    entry.inputTokens += call.inputTokens;
    entry.outputTokens += call.outputTokens;
    entry.avgLatencyMs += call.latencyMs;
    providerMap.set(key, entry);
  }
  const byProvider = Array.from(providerMap.values())
    .map((entry) => ({
      ...entry,
      avgLatencyMs: Math.round(entry.avgLatencyMs / Math.max(1, entry.calls)),
      errorRate: Math.round(((entry.provider === "Google" ? 0.021 : entry.provider === "OpenAI" ? 0.012 : 0.008) * 1000)) / 1000,
    }))
    .sort((a, b) => b.calls - a.calls);

  const specialistMap = new Map<SpecialistId, { calls: number; tokens: number }>();
  for (const call of calls) {
    const entry = specialistMap.get(call.specialist) ?? { calls: 0, tokens: 0 };
    entry.calls += 1;
    entry.tokens += call.inputTokens + call.outputTokens;
    specialistMap.set(call.specialist, entry);
  }
  const bySpecialist = Array.from(specialistMap.entries()).map(([specialist, value]) => ({
    specialist,
    calls: value.calls,
    tokens: value.tokens,
  }));

  return {
    totals: {
      calls: calls.length,
      inputTokens: totalInput,
      outputTokens: totalOutput,
      avgLatencyMs: avgLatency,
    },
    byDay: Array.from(byDayMap.entries()).map(([date, value]) => ({ date, ...value })),
    byProvider,
    bySpecialist,
    recentCalls: calls.slice(0, 40),
    runtime,
  };
}

// ---------------------------------------------------------------------------
// Audit events
// ---------------------------------------------------------------------------

const USER_ACTORS = new Set([
  "maya-chen",
  "arjun-patel",
  "lena-ortiz",
  "sam-okafor",
  "priya-nair",
  "diego-ramos",
]);

function actorFor(name: string): AuditEvent["actor"] {
  if (name === "github-app") return { name: "GitHub App", type: "github-app" };
  if (USER_ACTORS.has(name)) return { name, type: "user" };
  return { name, type: "system" };
}

interface AuditSeed {
  id: string;
  at: string;
  actor: string;
  action: AuditAction;
  repository: string;
  reference: string;
  description: string;
  metadata?: Record<string, string>;
}

const FORGEIQ = "khulnasoft-bot/forgeiq";
const GATEWAY = "khulnasoft-bot/gateway-edge";
const INGEST = "khulnasoft-bot/alert-ingest";
const SANDBOX = "khulnasoft-bot/sandbox-runner";
const INFRA = "khulnasoft-bot/infra-live";

const auditSeeds: AuditSeed[] = [
  {
    id: "evt-001",
    at: minutesAgo(6),
    actor: "forgeiq-worker",
    action: "review.completed",
    repository: FORGEIQ,
    reference: "PR #482",
    description: "AI review completed for PR #482 with 7 findings (1 critical) across 5 specialists.",
    metadata: { specialists: "5", findings: "7", duration: "18.7s" },
  },
  {
    id: "evt-002",
    at: minutesAgo(12),
    actor: "forgeiq-worker",
    action: "review.started",
    repository: FORGEIQ,
    reference: "PR #476",
    description: "AI review started for PR #476 (refactor/sandbox-check → main).",
  },
  {
    id: "evt-003",
    at: minutesAgo(22),
    actor: "github-app",
    action: "sync.completed",
    repository: FORGEIQ,
    reference: "sync:security",
    description: "Synced Dependabot alerts: 14 fetched, 1 new, 3 updated, 10 unchanged.",
    metadata: { provider: "github:dependabot" },
  },
  {
    id: "evt-004",
    at: minutesAgo(35),
    actor: "github-app",
    action: "sync.completed",
    repository: INFRA,
    reference: "sync:security",
    description: "Synced secret scanning alerts: 2 fetched, 1 new active secret.",
    metadata: { provider: "github:secret-scanning" },
  },
  {
    id: "evt-005",
    at: minutesAgo(45),
    actor: "forgeiq-worker",
    action: "review.completed",
    repository: FORGEIQ,
    reference: "PR #479",
    description: "AI review completed for PR #479 with 2 findings (0 critical).",
    metadata: { specialists: "5", findings: "2", duration: "13.0s" },
  },
  {
    id: "evt-006",
    at: hoursAgo(1.1),
    actor: "forgeiq-worker",
    action: "job.escalated",
    repository: FORGEIQ,
    reference: "J-1031",
    description: "Escalated remediation job J-1031: confirmed malicious dependency event-stream-utils@4.0.1.",
    metadata: { policy: "malware-always-escalate" },
  },
  {
    id: "evt-007",
    at: hoursAgo(2),
    actor: "forgeiq-worker",
    action: "review.started",
    repository: FORGEIQ,
    reference: "PR #479",
    description: "AI review started for PR #479 (fix/sticky-dismissals → main).",
  },
  {
    id: "evt-008",
    at: hoursAgo(3),
    actor: "forgeiq-worker",
    action: "sync.completed",
    repository: GATEWAY,
    reference: "sync:security",
    description: "Synced code scanning alerts: 3 fetched, 1 triaged, 2 unchanged.",
    metadata: { provider: "github:code-scanning" },
  },
  {
    id: "evt-009",
    at: hoursAgo(4),
    actor: "forgeiq-worker",
    action: "remediation.created",
    repository: GATEWAY,
    reference: "J-1034",
    description: "Planned code patch for finding on crates/router/src/retry.rs.",
    metadata: { action: "code-patch", generator: "ai:anthropic/claude-sonnet-4-5" },
  },
  {
    id: "evt-010",
    at: hoursAgo(5),
    actor: "forgeiq-worker",
    action: "patch.validated",
    repository: FORGEIQ,
    reference: "J-1041",
    description: "Validation passed for J-1041 (9 checks). Job is validated and awaiting human approval.",
    metadata: { checks: "9/9", dependency: "undici 6.19.2 → 6.21.0" },
  },
  {
    id: "evt-011",
    at: hoursAgo(7),
    actor: "maya-chen",
    action: "approval.granted",
    repository: FORGEIQ,
    reference: "J-1038",
    description: "Approved remediation patch for path traversal in packages/security/src/sarif.ts.",
    metadata: { finding: "sf-006", fingerprint: "58c2d9e1a4b7" },
  },
  {
    id: "evt-012",
    at: hoursAgo(9),
    actor: "arjun-patel",
    action: "fix-pr.published",
    repository: FORGEIQ,
    reference: "J-1036",
    description: "Published draft fix PR #481 for json5 2.2.2 → 2.2.4 (finding sf-008).",
    metadata: { pr: "481", draft: "true", branch: "forgeiq/fix-31a8c4e2f9b0" },
  },
  {
    id: "evt-013",
    at: hoursAgo(9.2),
    actor: "github-app",
    action: "fix-pr.published",
    repository: SANDBOX,
    reference: "J-1037",
    description: "Fix PR #34 observed merged; finding sf-018 marked resolved.",
    metadata: { pr: "34", tracked: "merged" },
  },
  {
    id: "evt-014",
    at: hoursAgo(11),
    actor: "forgeiq-worker",
    action: "remediation.created",
    repository: INGEST,
    reference: "J-1039",
    description: "Planned code patch to remove secret material from finding evidence.",
    metadata: { action: "code-patch" },
  },
  {
    id: "evt-015",
    at: hoursAgo(13),
    actor: "forgeiq-worker",
    action: "patch.validated",
    repository: INGEST,
    reference: "J-1039",
    description: "Validation passed for J-1039 (8 checks). Job is validated and awaiting human approval.",
    metadata: { checks: "8/8" },
  },
  {
    id: "evt-016",
    at: hoursAgo(16),
    actor: "forgeiq-worker",
    action: "patch.validated",
    repository: FORGEIQ,
    reference: "J-1040",
    description: "Validation passed for J-1040 after sandbox build (esbuild 0.19.11 → 0.25.0).",
    metadata: { checks: "9/9" },
  },
  {
    id: "evt-017",
    at: hoursAgo(21),
    actor: "forgeiq-worker",
    action: "job.escalated",
    repository: INGEST,
    reference: "J-1032",
    description: "Escalated remediation job J-1032: typosquatted dependency reqeusts==2.31.0.",
    metadata: { policy: "malware-always-escalate" },
  },
  {
    id: "evt-018",
    at: hoursAgo(22),
    actor: "forgeiq-worker",
    action: "review.completed",
    repository: GATEWAY,
    reference: "PR #128",
    description: "AI review completed for PR #128 with 4 findings (1 critical).",
    metadata: { specialists: "5", findings: "4", duration: "21.5s" },
  },
  {
    id: "evt-019",
    at: hoursAgo(22.1),
    actor: "forgeiq-worker",
    action: "job.failed",
    repository: GATEWAY,
    reference: "J-1029",
    description: "Sandbox validation failed for J-1029: streaming::rejects_unknown_tool_index. Retry scheduled (attempt 2 of 3).",
    metadata: { attempt: "2", maxAttempts: "3" },
  },
  {
    id: "evt-020",
    at: hoursAgo(24),
    actor: "diego-ramos",
    action: "finding.dismissed",
    repository: INGEST,
    reference: "sf-013",
    description: "Dismissed secret scanning alert 4 as a false positive: fixture string is not a live token.",
    metadata: { reason: "false-positive" },
  },
  {
    id: "evt-021",
    at: hoursAgo(26),
    actor: "forgeiq-worker",
    action: "review.completed",
    repository: SANDBOX,
    reference: "PR #33",
    description: "AI review completed for PR #33 with 2 findings (0 critical).",
    metadata: { specialists: "5", findings: "2", duration: "12.1s" },
  },
  {
    id: "evt-022",
    at: daysAgo(1.02),
    actor: "lena-ortiz",
    action: "approval.granted",
    repository: SANDBOX,
    reference: "J-1037",
    description: "Approved Golang base image bump 1.23.1 → 1.23.4 for sandbox-runner.",
    metadata: { finding: "sf-018" },
  },
  {
    id: "evt-023",
    at: daysAgo(1.05),
    actor: "forgeiq-worker",
    action: "review.completed",
    repository: GATEWAY,
    reference: "PR #126",
    description: "AI review completed for PR #126 with 3 findings (0 critical).",
    metadata: { specialists: "5", findings: "3", duration: "16.8s" },
  },
  {
    id: "evt-024",
    at: daysAgo(1.5),
    actor: "forgeiq-worker",
    action: "job.failed",
    repository: FORGEIQ,
    reference: "J-1030",
    description: "Remediation job J-1030 rejected at publish: patch base 4f2a9c1 is stale (main advanced to 9b1e4d7).",
    metadata: { reason: "stale-patch" },
  },
  {
    id: "evt-025",
    at: daysAgo(2.1),
    actor: "forgeiq-worker",
    action: "patch.validated",
    repository: SANDBOX,
    reference: "J-1037",
    description: "Validation passed for J-1037 (8 checks): Docker build and Go tests in sandbox.",
    metadata: { checks: "8/8" },
  },
  {
    id: "evt-026",
    at: daysAgo(3),
    actor: "maya-chen",
    action: "fix-pr.published",
    repository: FORGEIQ,
    reference: "J-1028",
    description: "Published draft fix PR #477 for braces 3.0.2 → 3.0.3 (finding sf-016).",
    metadata: { pr: "477", draft: "true" },
  },
  {
    id: "evt-027",
    at: daysAgo(3.2),
    actor: "github-app",
    action: "fix-pr.published",
    repository: FORGEIQ,
    reference: "J-1028",
    description: "Fix PR #477 observed merged; finding sf-016 marked resolved.",
    metadata: { pr: "477", tracked: "merged" },
  },
  {
    id: "evt-028",
    at: daysAgo(4.2),
    actor: "forgeiq-worker",
    action: "review.completed",
    repository: GATEWAY,
    reference: "PR #121",
    description: "AI review completed for PR #121 with 1 low finding.",
    metadata: { specialists: "5", findings: "1", duration: "13.2s" },
  },
  {
    id: "evt-029",
    at: daysAgo(6),
    actor: "maya-chen",
    action: "policy.updated",
    repository: "organization",
    reference: "review-policy",
    description: "Updated review policy: security specialist is now required for all non-draft pull requests.",
    metadata: { change: "requiredSpecialists += security" },
  },
  {
    id: "evt-030",
    at: daysAgo(7.4),
    actor: "github-app",
    action: "sync.completed",
    repository: SANDBOX,
    reference: "sync:security",
    description: "Synced Dependabot alerts: 2 fetched, 1 new, 1 unchanged.",
    metadata: { provider: "github:dependabot" },
  },
];

export const auditEvents: AuditEvent[] = auditSeeds
  .map((seed) => ({
    id: seed.id,
    at: seed.at,
    actor: actorFor(seed.actor),
    action: seed.action,
    repository: seed.repository,
    repositoryId:
      seed.repository === FORGEIQ
        ? "repo-forgeiq"
        : seed.repository === GATEWAY
          ? "repo-gateway-edge"
          : seed.repository === INGEST
            ? "repo-alert-ingest"
            : seed.repository === SANDBOX
              ? "repo-sandbox-runner"
              : seed.repository === INFRA
                ? "repo-infra-live"
                : "organization",
    reference: seed.reference,
    description: seed.description,
    metadata: seed.metadata ?? {},
  }))
  .sort((a, b) => (a.at < b.at ? 1 : -1));

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export const demoNotifications: NotificationItem[] = [
  {
    id: "notif-1",
    at: minutesAgo(8),
    title: "Critical finding on PR #482",
    body: "Security specialist: retry warning logs provider request headers.",
    kind: "critical",
    href: "/app/pull-requests/pr-482",
    read: false,
  },
  {
    id: "notif-2",
    at: minutesAgo(35),
    title: "Active secret detected in infra-live",
    body: "A Slack webhook URL is exposed in helm/forgeiq/values.yaml. Revoke and rotate.",
    kind: "critical",
    href: "/app/security/findings",
    read: false,
  },
  {
    id: "notif-3",
    at: hoursAgo(1.1),
    title: "Remediation escalated: J-1031",
    body: "Confirmed malicious dependency event-stream-utils@4.0.1 requires human review.",
    kind: "approval",
    href: "/app/remediation/J-1031",
    read: false,
  },
  {
    id: "notif-4",
    at: hoursAgo(7),
    title: "J-1038 is approved and ready to publish",
    body: "Maya Chen approved the path traversal patch in packages/security/src/sarif.ts.",
    kind: "approval",
    href: "/app/remediation/J-1038",
    read: true,
  },
  {
    id: "notif-5",
    at: hoursAgo(14),
    title: "Security sync failed for alert-ingest",
    body: "Installation token lacks code scanning read access. Check GitHub App permissions.",
    kind: "sync",
    href: "/app/settings/github",
    read: true,
  },
  {
    id: "notif-6",
    at: hoursAgo(22),
    title: "Review completed for PR #128",
    body: "4 findings, 1 critical. CI is failing on crates/router tests.",
    kind: "review",
    href: "/app/pull-requests/pr-128",
    read: true,
  },
];

export const DAY_KEYS_30 = lastDays(30);
export const ISO_SAMPLE = isoOnDay(DAY_KEYS_30[0] ?? "2026-01-01");
