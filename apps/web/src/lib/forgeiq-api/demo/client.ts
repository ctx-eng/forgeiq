import { PAGE_SEARCH_ITEMS } from "../../navigation";
import type { ForgeIQApi } from "../client";
import type {
  AiProviderSettings,
  AiUsageOverview,
  AssistantRequest,
  AssistantResponse,
  AuditEvent,
  DashboardData,
  DashboardMetric,
  EngineeringMetrics,
  GitHubIntegrationStatus,
  NotificationItem,
  OnboardingOptions,
  Organization,
  PRReviewDetail,
  PullRequest,
  Repository,
  ReviewFinding,
  ReviewPolicySettings,
  ReviewRunSummary,
  RiskLevel,
  SearchItem,
  SecurityFindingRecord,
  SecurityOverview,
  SecurityPolicySettings,
  Severity,
  SpecialistId,
  TeamInvitation,
  TeamMember,
  RemediationJobRecord,
  RemediationState,
} from "../types";
import {
  aiRuntime,
  auditEvents,
  buildAiUsageOverview,
  demoNotifications,
  demoOrganizations,
  demoTeamInvitations,
  demoTeamMembers,
  modelUsage,
} from "./analytics";
import {
  PENDING_REMEDIATION_STATES,
  findRemediationJob,
  remediationJobs,
} from "./remediation";
import { repositoryFixtures, type RepositoryFixture } from "./repositories";
import {
  findReviewDetail,
  pullRequests,
  reviewDetails,
  reviewRunSummaries,
} from "./reviews";
import {
  OPEN_SECURITY_STATUSES,
  PROVIDER_LABELS,
  buildSecurityOverview,
  findSecurityFinding,
  securityFindings,
} from "./security";
import {
  aiProviderSettings,
  githubIntegration,
  onboardingOptions,
  reviewPolicySettings,
  securityPolicySettings,
} from "./settings";
import { lastDays, stableHex } from "./utils";

const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];
const SEVERITY_RANK: Record<Severity, number> = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };
const REMEDIATION_STATE_ORDER: RemediationState[] = [
  "planned",
  "patch-generated",
  "validating",
  "validated",
  "approved",
  "published",
  "failed",
  "rejected",
  "escalated",
];

const CATEGORY_LABELS: Record<string, string> = {
  dependency: "Dependencies",
  "code-security": "Code security",
  secret: "Secrets",
  malware: "Malware",
  "code-quality": "Code quality",
};

function enrichRepository(base: RepositoryFixture): Repository {
  const repoFindings = securityFindings.filter((finding) => finding.repository === base.fullName);
  const open = repoFindings.filter((finding) => OPEN_SECURITY_STATUSES.includes(finding.status));
  const critical = open.filter((finding) => finding.severity === "critical").length;
  const openPrs = pullRequests.filter(
    (pr) => pr.repositoryId === base.id && (pr.state === "open" || pr.state === "draft")
  ).length;
  const healthScore = Math.max(12, Math.min(99, 96 - open.length * 3 - critical * 5));
  const securityStatus: Repository["securityStatus"] =
    critical > 0 ? "critical" : open.some((finding) => finding.severity === "high") ? "attention" : "healthy";
  return {
    ...base,
    openFindings: open.length,
    criticalFindings: critical,
    openPullRequests: openPrs,
    healthScore,
    securityStatus,
  };
}

const repositories: Repository[] = repositoryFixtures.map(enrichRepository);
const reviewsByActivity = [...reviewRunSummaries].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));

// ---------------------------------------------------------------------------
// Aggregate builders
// ---------------------------------------------------------------------------

function buildReviewVolume(): { date: string; reviews: number; findings: number }[] {
  return lastDays(30).map((date, index) => {
    const wave = Math.sin(index / 3.6);
    const ramp = index / 29;
    const reviews = Math.max(1, Math.round(3 + ramp * 2.2 + wave * 1.3));
    const findings = Math.max(0, Math.round(reviews * 2.1 + Math.cos(index / 4) * 1.2));
    return { date, reviews, findings };
  });
}

function buildAvgReviewMinutes(): { date: string; minutes: number }[] {
  return lastDays(14).map((date, index) => {
    const value = 16.4 + Math.sin(index / 2.8) * 2.4 - (index > 10 ? 1.2 : 0);
    return { date, minutes: Math.round(value * 10) / 10 };
  });
}

function buildRemediationTrend(): EngineeringMetrics["remediationTrend"] {
  const starts = lastDays(56).filter((_, index) => index % 7 === 0);
  const validated = [3, 4, 5, 4, 6, 5, 7, 6];
  const published = [2, 3, 3, 3, 5, 4, 6, 5];
  const failed = [0, 1, 1, 1, 1, 1, 1, 1];
  return starts.map((week, index) => {
    const validatedCount = validated[index % validated.length] ?? 4;
    const publishedCount = published[index % published.length] ?? 3;
    const failedCount = failed[index % failed.length] ?? 0;
    return {
      week,
      planned: validatedCount + failedCount + 1,
      validated: validatedCount,
      published: publishedCount,
      failed: failedCount,
    };
  });
}

function buildEngineeringMetrics(): EngineeringMetrics {
  const reviewVolume = buildReviewVolume();
  const ai = buildAiUsageOverview(modelUsage, aiRuntime);
  const reviews = reviewVolume.reduce((total, day) => total + day.reviews, 0);
  const findings = reviewVolume.reduce((total, day) => total + day.findings, 0);
  const overview = buildSecurityOverview(securityFindings, securityPolicySettings.gateSeverity);

  const outcomes: Record<RemediationState, number> = {
    planned: 0,
    "patch-generated": 0,
    validating: 0,
    validated: 0,
    approved: 0,
    published: 0,
    failed: 0,
    rejected: 0,
    escalated: 0,
  };
  for (const job of remediationJobs) {
    outcomes[job.state] += 1;
  }
  const attempted = outcomes.published + outcomes.failed + outcomes.rejected;
  const completionRate = attempted > 0 ? Math.round((outcomes.published / attempted) * 100) : 0;
  const reviewMinutes = buildAvgReviewMinutes();

  return {
    totals: {
      reviews,
      avgReviewTimeMs: Math.round(
        (reviewMinutes.reduce((total, day) => total + day.minutes, 0) / Math.max(1, reviewMinutes.length)) * 60000
      ),
      findingsPerReview: reviews > 0 ? Math.round((findings / reviews) * 10) / 10 : 0,
      repeatedFindings: 3,
      remediationCompletionRate: completionRate,
      fixPrsPublished: outcomes.published,
    },
    reviewVolume,
    avgReviewTime: reviewMinutes,
    findingsBySeverity: SEVERITY_ORDER.filter((severity) => overview.severityCounts[severity] > 0).map((severity) => ({
      severity,
      count: overview.severityCounts[severity],
    })),
    findingsByCategory: Object.entries(overview.categoryCounts)
      .filter(([, count]) => count > 0)
      .map(([category, count]) => ({ category: CATEGORY_LABELS[category] ?? category, count }))
      .sort((a, b) => b.count - a.count),
    repeatedFindings: [
      {
        fingerprint: stableHex("repeat|router|budget"),
        title: "Retry budget is charged after the provider call settles",
        repository: "khulnasoft-bot/forgeiq",
        occurrences: 3,
        lastSeenAt: new Date(Date.now() - 11 * 60000).toISOString(),
      },
      {
        fingerprint: stableHex("repeat|sarif|non-null"),
        title: "Non-null assertion on rule lookup in SARIF adapter",
        repository: "khulnasoft-bot/forgeiq",
        occurrences: 2,
        lastSeenAt: new Date(Date.now() - 5 * 3600000).toISOString(),
      },
      {
        fingerprint: stableHex("repeat|stream|bounds"),
        title: "Tool-call fragments indexed without bounds checks",
        repository: "khulnasoft-bot/gateway-edge",
        occurrences: 2,
        lastSeenAt: new Date(Date.now() - 58 * 60000).toISOString(),
      },
    ],
    remediationOutcomes: REMEDIATION_STATE_ORDER.filter((state) => outcomes[state] > 0).map((state) => ({
      state,
      count: outcomes[state],
    })),
    remediationTrend: buildRemediationTrend(),
    ai,
  };
}

function buildMetricsForDashboard(): { metrics: DashboardMetric[]; reviewVolume: { date: string; reviews: number; findings: number }[] } {
  const reviewVolume = buildReviewVolume();
  const overview = buildSecurityOverview(securityFindings, securityPolicySettings.gateSeverity);
  const reviews = reviewVolume.reduce((total, day) => total + day.reviews, 0);
  const lastWeek = reviewVolume.slice(-7).reduce((total, day) => total + day.reviews, 0);
  const previousWeek = reviewVolume.slice(-14, -7).reduce((total, day) => total + day.reviews, 0);
  const reviewDelta = previousWeek > 0 ? Math.round(((lastWeek - previousWeek) / previousWeek) * 100) : 0;

  const openPrs = pullRequests.filter((pr) => pr.state === "open" || pr.state === "draft");
  const inProgress = openPrs.filter((pr) => pr.reviewStatus === "running" || pr.reviewStatus === "queued").length;

  const reviewCritical = reviewDetails.reduce(
    (total, detail) =>
      total + detail.run.findings.filter((finding) => finding.severity === "critical" && finding.resolution === "open").length,
    0
  );
  const securityCritical = overview.severityCounts.critical;

  const pendingJobs = remediationJobs.filter((job) => PENDING_REMEDIATION_STATES.includes(job.state));
  const awaitingApproval = remediationJobs.filter((job) => job.state === "validated").length;

  const analyzedRepos = repositories.filter((repo) => repo.analysisLanguages.length > 0).length;

  const metrics: DashboardMetric[] = [
    {
      id: "repositories",
      label: "Connected Repositories",
      value: String(repositories.length),
      rawValue: repositories.length,
      hint: `${analyzedRepos} indexed for code review · ${repositories.length - analyzedRepos} metadata-only`,
      trend: null,
      href: "/app/repositories",
    },
    {
      id: "open-prs",
      label: "Open Pull Requests",
      value: String(openPrs.length),
      rawValue: openPrs.length,
      hint: `${inProgress} review${inProgress === 1 ? "" : "s"} in progress`,
      trend: null,
      href: "/app/pull-requests",
    },
    {
      id: "reviews",
      label: "Reviews Completed",
      value: String(reviews),
      rawValue: reviews,
      hint: "Last 30 days across all connected repositories",
      trend: {
        label: `${reviewDelta >= 0 ? "+" : ""}${reviewDelta}% vs prior week`,
        direction: reviewDelta > 0 ? "up" : reviewDelta < 0 ? "down" : "flat",
        good: reviewDelta >= 0,
      },
      href: "/app/reviews",
    },
    {
      id: "critical",
      label: "Critical Findings",
      value: String(securityCritical + reviewCritical),
      rawValue: securityCritical + reviewCritical,
      hint: `${securityCritical} open in security · ${reviewCritical} in active PR reviews`,
      trend: null,
      href: "/app/security/findings?severity=critical",
    },
    {
      id: "security",
      label: "Open Security Findings",
      value: String(overview.openFindings),
      rawValue: overview.openFindings,
      hint: `${overview.severityCounts.critical} critical · ${overview.severityCounts.high} high`,
      trend: null,
      href: "/app/security",
    },
    {
      id: "remediation",
      label: "Pending Remediation Jobs",
      value: String(pendingJobs.length),
      rawValue: pendingJobs.length,
      hint: `${awaitingApproval} validated patch${awaitingApproval === 1 ? "" : "es"} awaiting approval`,
      trend: null,
      href: "/app/remediation",
    },
  ];

  return { metrics, reviewVolume };
}

function buildDashboardData(): DashboardData {
  const { metrics, reviewVolume } = buildMetricsForDashboard();
  const overview = buildSecurityOverview(securityFindings, securityPolicySettings.gateSeverity);

  const repositoryRisk = repositories
    .map((repo) => {
      const counts = overview.repositoryCounts.find((entry) => entry.repository === repo.fullName);
      const riskScore = counts
        ? Math.min(100, counts.critical * 25 + counts.high * 12 + counts.medium * 6 + counts.low * 2)
        : 0;
      return {
        repositoryId: repo.id,
        name: repo.name,
        fullName: repo.fullName,
        riskScore,
        openFindings: repo.openFindings,
        criticalFindings: repo.criticalFindings,
        healthScore: repo.healthScore,
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore);

  const recentPullRequests = [...pullRequests]
    .sort((a, b) => (a.lastActivityAt < b.lastActivityAt ? 1 : -1))
    .slice(0, 5);

  const criticalFindings = securityFindings
    .filter((finding) => finding.severity === "critical" && OPEN_SECURITY_STATUSES.includes(finding.status))
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || (a.lastSeenAt < b.lastSeenAt ? 1 : -1));

  const pendingApprovals = remediationJobs
    .filter((job) => job.state === "validated")
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

  const remediationTrend = buildRemediationTrend().slice(-8).map(({ week, validated, published }) => ({
    week,
    validated,
    published,
  }));

  return {
    metrics,
    reviewActivity: reviewVolume.slice(-14),
    findingsBySeverity: SEVERITY_ORDER.filter((severity) => overview.severityCounts[severity] > 0).map((severity) => ({
      severity,
      count: overview.severityCounts[severity],
    })),
    findingsByCategory: Object.entries(overview.categoryCounts)
      .filter(([, count]) => count > 0)
      .map(([category, count]) => ({ category: CATEGORY_LABELS[category] ?? category, count }))
      .sort((a, b) => b.count - a.count),
    repositoryRisk,
    remediationTrend,
    recentActivity: auditEvents.slice(0, 7),
    recentPullRequests,
    criticalFindings,
    pendingApprovals,
    recentReviews: reviewsByActivity.slice(0, 5),
    repositoryHealth: repositories
      .map((repo) => ({
        repositoryId: repo.id,
        name: repo.name,
        fullName: repo.fullName,
        healthScore: repo.healthScore,
        securityStatus: repo.securityStatus,
        openFindings: repo.openFindings,
        lastIndexedAt: repo.lastIndexedAt,
      }))
      .sort((a, b) => a.healthScore - b.healthScore),
  };
}

function buildSearchIndex(): SearchItem[] {
  const items: SearchItem[] = [...PAGE_SEARCH_ITEMS];

  for (const pr of pullRequests) {
    items.push({
      id: `search-${pr.id}`,
      label: `#${pr.number} ${pr.title}`,
      description: `${pr.repositoryFullName} · ${pr.author.name} · ${pr.risk} risk`,
      href: `/app/pull-requests/${pr.id}`,
      group: "Pull requests",
      keywords: `${pr.title} #${pr.number} ${pr.repositoryFullName} ${pr.author.name} ${pr.author.login} ${pr.headBranch} pull request`,
    });
  }

  for (const repo of repositories) {
    items.push({
      id: `search-${repo.id}`,
      label: repo.fullName,
      description: `${repo.primaryLanguage} · ${repo.openFindings} open findings · health ${repo.healthScore}`,
      href: `/app/repositories/${repo.id}`,
      group: "Repositories",
      keywords: `${repo.fullName} ${repo.name} ${repo.description} repository`,
    });
  }

  for (const finding of securityFindings) {
    items.push({
      id: `search-${finding.id}`,
      label: finding.title,
      description: `${finding.repository} · ${finding.severity} · ${finding.source.label}`,
      href: `/app/security/findings?finding=${finding.id}`,
      group: "Security findings",
      keywords: `${finding.title} ${finding.repository} ${finding.category} ${finding.severity} ${finding.source.label} ${finding.evidence.ruleId ?? ""} ${finding.location?.packageName ?? ""}`,
    });
  }

  return items;
}

// ---------------------------------------------------------------------------
// Demo assistant
// ---------------------------------------------------------------------------

function formatFindingLine(finding: ReviewFinding): string {
  return `- [${finding.severity.toUpperCase()}] ${finding.title} — ${finding.path}:${finding.startLine} (${Math.round(finding.confidence * 100)}% confidence)`;
}

function answerFromContext(request: AssistantRequest): AssistantResponse {
  const detail = findReviewDetail(request.pullRequestId);
  if (!detail) {
    return {
      answer:
        "I could not find that pull request in the current review snapshot. Open a pull request from the inbox and ask again.",
      mode: "demo",
      sources: [],
    };
  }

  const { pullRequest: pr, run } = detail;
  const question = request.question.trim().toLowerCase();
  const selected = request.findingId ? run.findings.find((finding) => finding.id === request.findingId) ?? null : null;
  const critical = run.findings.filter((finding) => finding.severity === "critical" || finding.severity === "high");
  const focus = selected ?? critical[0] ?? run.findings[0] ?? null;
  const sources: AssistantResponse["sources"] = [];

  const withSources = (answer: string, findings: ReviewFinding[]): AssistantResponse => {
    const used = findings.length > 0 ? findings : focus ? [focus] : [];
    for (const finding of used.slice(0, 4)) {
      sources.push({ label: `${finding.title} (${finding.severity})`, path: finding.path, line: finding.startLine });
    }
    return { answer, mode: "demo", sources: dedupeSources(sources) };
  };

  if (question.includes("test")) {
    const testFiles = run.files.filter((file) => /test|spec/i.test(file.path)).map((file) => file.path);
    const scenarios = (critical.length > 0 ? critical : run.findings).slice(0, 4);
    const lines = [
      `Here are additional tests I would add for PR #${pr.number}, based on the review findings:`,
      "",
      ...scenarios.map(
        (finding, index) =>
          `${index + 1}. ${finding.title}\n   Target: ${finding.path}:${finding.startLine}\n   Assert: ${finding.recommendation.split(".")[0]}.\n   Suggested file: ${finding.path.replace(/\.(ts|tsx|go|rs)$/, ".test.$1").replace(".test..test.", ".test.")}`
      ),
      "",
      testFiles.length > 0
        ? `Existing test files in this PR: ${testFiles.join(", ")}. Extend these before adding new suites.`
        : "No test files are touched by this PR — add a focused regression test next to the changed module.",
      "",
      "Because this is demo mode, these are suggestions only; nothing was written to the repository.",
    ];
    return withSources(lines.join("\n"), scenarios);
  }

  if (/(dependency|package|advisory|cve|ghsa|version)/.test(question)) {
    const repoDeps = securityFindings.filter(
      (finding) =>
        finding.repository === pr.repositoryFullName &&
        (finding.category === "dependency" || finding.category === "malware" || finding.location?.packageName)
    );
    const lines = [
      `Dependency context for ${pr.repositoryFullName}:`,
      ...(repoDeps.length > 0
        ? repoDeps.slice(0, 5).map((finding) => {
            const pkg = finding.location?.packageName ?? "package";
            const affected = finding.evidence.affectedVersion ? ` ${finding.evidence.affectedVersion}` : "";
            const fixed = finding.evidence.fixedVersion ? ` → fixed in ${finding.evidence.fixedVersion}` : "";
            return `- ${pkg}${affected}${fixed} · ${finding.severity.toUpperCase()} · ${finding.status.replace("-", " ")} · ${finding.title}`;
          })
        : ["- No tracked dependency findings for this repository in the current snapshot."]),
      "",
      pr.changedFiles > 0 && run.files.some((file) => /package\.json|Cargo|go\.mod|requirements/.test(file.path))
        ? "This PR modifies a dependency manifest, so the dependency-scope validation check in remediation applies."
        : "This PR does not change a dependency manifest.",
      "",
      "Remediation for dependency findings uses the deterministic bump generator; patches stay bound to the PR base commit and require human approval before a fix PR is published.",
    ];
    const dependencySources = repoDeps.slice(0, 3).map((finding) => ({
      label: `${finding.location?.packageName ?? finding.title}`,
      path: finding.location?.path,
      line: finding.location?.startLine,
    }));
    sources.push(...dependencySources);
    return { answer: lines.join("\n"), mode: "demo", sources: dedupeSources(sources) };
  }

  if (/(break|production|prod|merge risk|blast radius|blast|outage|regress)/.test(question)) {
    const lines = [
      `Merge risk for PR #${pr.number} is ${run.mergeRisk.level.toUpperCase()} (${run.mergeRisk.score}/100).`,
      "",
      run.mergeRisk.rationale,
      "",
      "Risk factors:",
      ...run.mergeRisk.factors.map((factor) => `- ${factor.impact === "negative" ? "Risk" : factor.impact === "positive" ? "Mitigating" : "Neutral"}: ${factor.label} — ${factor.detail}`),
      "",
      `Blast radius: ${run.changeImpact.blastRadius}`,
      ...(run.changeImpact.riskNotes.length > 0 ? ["", "How it could break production:", ...run.changeImpact.riskNotes.map((note) => `- ${note}`)] : []),
      "",
      critical.length > 0
        ? `The findings most likely to reach production are:\n${critical.slice(0, 4).map(formatFindingLine).join("\n")}`
        : "No critical or high findings were reported for this pull request.",
    ];
    return withSources(lines.join("\n"), critical);
  }

  const asksAboutPr = /pull request|\bpr\b|pr #|summar|overview/.test(question);
  const asksAboutFinding =
    /(why|important|impact|this finding|the finding)/.test(question) ||
    (question.includes("explain") && selected !== null && !asksAboutPr);

  if (asksAboutFinding) {
    if (!focus) {
      return withSources(
        "This pull request has no findings to explain. Pick another pull request or ask me to explain the PR itself.",
        []
      );
    }
    const lines = [
      `"${focus.title}" (${focus.severity}, ${focus.specialist} specialist) matters because:`,
      "",
      focus.whyItMatters,
      "",
      `What was observed in ${focus.path}:${focus.startLine}:`,
      focus.message,
      "",
      "Evidence from the diff:",
      "```",
      focus.evidence,
      "```",
      "",
      `Confidence: ${Math.round(focus.confidence * 100)}% · Source: ${focus.source === "ai" ? "AI specialist, validated against the changed lines" : "deterministic rule"}.`,
      "",
      focus.suggestedPatch
        ? `Suggested fix:\n${focus.recommendation}\n\n\`\`\`diff\n${focus.suggestedPatch}\n\`\`\``
        : focus.recommendation,
    ];
    return withSources(lines.join("\n"), [focus]);
  }

  if (/(security|vulnerab|attack|exploit|secret|credential)/.test(question)) {
    const securityFindingsInPr = run.findings.filter((finding) => finding.category === "security");
    const securitySpecialist = run.specialists.find((specialist) => specialist.id === "security");
    const lines = [
      `Security impact for PR #${pr.number}:`,
      "",
      securitySpecialist ? securitySpecialist.summary : "The security specialist did not run for this pull request.",
      ...(securityFindingsInPr.length > 0
        ? ["", "Security findings in this review:", ...securityFindingsInPr.map(formatFindingLine)]
        : ["", "No security-category findings were reported in this review."]),
      "",
      securityFindingsInPr.length > 0
        ? `The most serious issue is "${(securityFindingsInPr[0] as ReviewFinding).title}": ${(securityFindingsInPr[0] as ReviewFinding).whyItMatters}`
        : "For repository-level exposure, check the Security → Findings view; dependency and secret findings are tracked separately from pull request reviews.",
      "",
      "Reminder: secrets are never auto-remediated. Revoke and rotate exposed credentials manually; ForgeIQ only recommends the action.",
    ];
    return withSources(lines.join("\n"), securityFindingsInPr.length > 0 ? securityFindingsInPr : []);
  }

  if (/(fix|patch|remediat|suggest|how do i|resolve)/.test(question)) {
    const target = focus;
    if (!target) {
      return withSources(
        `There are no findings to patch for PR #${pr.number}. Suggested next steps from the review:\n${run.nextSteps.map((step) => `- ${step}`).join("\n")}`,
        []
      );
    }
    const lines = [
      `Safe fix for "${target.title}":`,
      "",
      target.recommendation,
      "",
      "Proposed patch:",
      "```diff",
      target.suggestedPatch || target.evidence,
      "```",
      "",
      `Why this is safe: it addresses the evidence at ${target.path}:${target.startLine} without changing unrelated behaviour. Apply it in the PR branch, then re-run the ${target.specialist} specialist before merging.`,
      "",
      "If this is a security or dependency finding, you can also open Security → Findings and use Generate remediation task; patch publication always requires human approval.",
    ];
    return withSources(lines.join("\n"), [target]);
  }

  if (/(explain|summary|summarize|overview|what does this pr|review)/.test(question)) {
    const lines = [
      `PR #${pr.number} — ${pr.title}`,
      `${pr.repositoryFullName} · ${pr.headBranch} → ${pr.baseBranch} · ${pr.changedFiles} file(s), +${pr.additions} / −${pr.deletions}`,
      "",
      run.summary,
      "",
      `Specialists: ${run.specialists.filter((specialist) => specialist.status === "completed").length}/${run.specialists.length} completed · confidence ${Math.round(run.confidence * 100)}% · merge risk ${run.mergeRisk.level} (${run.mergeRisk.score}/100).`,
      "",
      run.findings.length > 0
        ? `Findings (${run.findings.length}):\n${run.findings.slice(0, 5).map(formatFindingLine).join("\n")}`
        : "No findings were reported for this pull request.",
      "",
      "Suggested next steps:",
      ...run.nextSteps.map((step) => `- ${step}`),
    ];
    return withSources(lines.join("\n"), run.findings.slice(0, 4));
  }

  return withSources(
    [
      `I'm looking at PR #${pr.number} (${pr.title})${selected ? ` and the selected finding "${selected.title}"` : ""}.`,
      "",
      "Ask me to:",
      "- explain this pull request",
      "- explain why a finding matters or its security impact",
      "- assess how it could break production",
      "- suggest a safe fix or generate test ideas",
      "- walk through affected dependencies",
      "",
      selected
        ? `Selected finding summary: ${selected.message}`
        : run.findings.length > 0
          ? `Quick summary: ${run.findings.length} finding(s), most severe is "${(run.findings[0] as ReviewFinding).title}" (${(run.findings[0] as ReviewFinding).severity}).`
          : "This pull request currently has no findings.",
    ].join("\n"),
    selected ? [selected] : []
  );
}

function dedupeSources(sources: AssistantResponse["sources"]): AssistantResponse["sources"] {
  const seen = new Set<string>();
  return sources.filter((source) => {
    const key = `${source.label}|${source.path ?? ""}|${source.line ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---------------------------------------------------------------------------
// Demo API implementation
// ---------------------------------------------------------------------------

export const demoForgeIQApi: ForgeIQApi = {
  mode: "demo",
  isDemo: () => true,

  async getOrganizations(): Promise<Organization[]> {
    return demoOrganizations;
  },

  async getRepositories(): Promise<Repository[]> {
    return repositories;
  },

  async getRepository(id: string): Promise<Repository | null> {
    return repositories.find((repo) => repo.id === id) ?? null;
  },

  async listPullRequests(): Promise<PullRequest[]> {
    return pullRequests;
  },

  async getPullRequestReview(id: string): Promise<PRReviewDetail | null> {
    return findReviewDetail(id) ?? null;
  },

  async listReviewRuns(): Promise<ReviewRunSummary[]> {
    return reviewsByActivity;
  },

  async listSecurityFindings(): Promise<SecurityFindingRecord[]> {
    return securityFindings;
  },

  async getSecurityFinding(id: string): Promise<SecurityFindingRecord | null> {
    return findSecurityFinding(id) ?? null;
  },

  async getSecurityOverview(): Promise<SecurityOverview> {
    return buildSecurityOverview(securityFindings, securityPolicySettings.gateSeverity);
  },

  async listRemediationJobs(): Promise<RemediationJobRecord[]> {
    return remediationJobs;
  },

  async getRemediationJob(id: string): Promise<RemediationJobRecord | null> {
    return findRemediationJob(id) ?? null;
  },

  async getDashboard(): Promise<DashboardData> {
    return buildDashboardData();
  },

  async getEngineeringMetrics(): Promise<EngineeringMetrics> {
    return buildEngineeringMetrics();
  },

  async getAiUsage(): Promise<AiUsageOverview> {
    return buildAiUsageOverview(modelUsage, aiRuntime);
  },

  async listAuditEvents(): Promise<AuditEvent[]> {
    return auditEvents;
  },

  async getAiProviderSettings(): Promise<AiProviderSettings> {
    return aiProviderSettings;
  },

  async getReviewPolicy(): Promise<ReviewPolicySettings> {
    return reviewPolicySettings;
  },

  async getSecurityPolicy(): Promise<SecurityPolicySettings> {
    return securityPolicySettings;
  },

  async getGitHubIntegration(): Promise<GitHubIntegrationStatus> {
    return githubIntegration;
  },

  async getTeamMembers(): Promise<TeamMember[]> {
    return demoTeamMembers;
  },

  async listTeamInvitations(): Promise<TeamInvitation[]> {
    return demoTeamInvitations;
  },

  async getNotifications(): Promise<NotificationItem[]> {
    return demoNotifications;
  },

  async getOnboardingOptions(): Promise<OnboardingOptions> {
    return onboardingOptions;
  },

  async getSearchIndex(): Promise<SearchItem[]> {
    return buildSearchIndex();
  },

  async answerAssistant(request: AssistantRequest): Promise<AssistantResponse> {
    return answerFromContext(request);
  },
};

export const DEMO_SPECIALIST_ROUTING: { specialist: SpecialistId; provider: string; model: string }[] =
  aiProviderSettings.specialistRouting.map((row) => ({
    specialist: row.specialist,
    provider: row.providerId,
    model: row.model,
  }));

export const DEMO_PROVIDER_LABELS = PROVIDER_LABELS;

export const DEMO_RISK_ORDER: Record<RiskLevel, number> = { critical: 4, high: 3, medium: 2, low: 1 };
