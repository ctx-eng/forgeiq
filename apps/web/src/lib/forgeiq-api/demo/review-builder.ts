import type {
  AIReviewStatus,
  CIStatus,
  DiffLine,
  FindingCategory,
  FindingResolution,
  GitChangeStatus,
  MergeRiskFactor,
  PRFileDiff,
  PRReviewDetail,
  PRState,
  PullRequest,
  PullRequestAuthor,
  ReviewFinding,
  ReviewSpecialist,
  ReviewRunSummary,
  RiskLevel,
  Severity,
  SpecialistId,
  SpecialistStatus,
} from "../types";
import {
  addMs,
  countDiffStats,
  findLineByAnchor,
  languageFromPath,
  minutesAgo,
  parseUnifiedDiff,
  stableHex,
} from "./utils";

export const SPECIALIST_DEFINITIONS: {
  id: SpecialistId;
  label: string;
  description: string;
  provider: string;
  model: string;
}[] = [
  {
    id: "security",
    label: "Security",
    description: "Secrets, injection, unsafe data flows, and authorization gaps.",
    provider: "Anthropic",
    model: "claude-sonnet-4-5",
  },
  {
    id: "correctness",
    label: "Correctness",
    description: "Logic errors, edge cases, and contract mismatches.",
    provider: "OpenAI",
    model: "gpt-5-mini",
  },
  {
    id: "reliability",
    label: "Reliability",
    description: "Retries, timeouts, resource limits, and failure handling.",
    provider: "Anthropic",
    model: "claude-sonnet-4-5",
  },
  {
    id: "performance",
    label: "Performance",
    description: "Hot paths, allocation, I/O, and token efficiency.",
    provider: "Google",
    model: "gemini-2.5-flash",
  },
  {
    id: "testing",
    label: "Testing",
    description: "Coverage of changed lines and regression risk.",
    provider: "OpenAI",
    model: "gpt-5-mini",
  },
];

export interface FileSeed {
  path: string;
  status?: GitChangeStatus;
  summary: string;
  diff: string;
}

export interface FindingSeed {
  id: string;
  ruleId: string;
  title: string;
  severity: Severity;
  confidence: number;
  category: FindingCategory;
  specialist?: SpecialistId;
  path: string;
  anchor: string;
  anchorEnd?: string;
  message: string;
  whyItMatters: string;
  evidence: string;
  recommendation: string;
  suggestedPatch: string;
  source?: "static" | "ai";
}

export interface SpecialistOverride {
  status?: SpecialistStatus;
  summary?: string;
  durationMs?: number;
  confidence?: number;
}

export interface ReviewSeed {
  id: string;
  number: number;
  title: string;
  description: string;
  repositoryId: string;
  repositoryFullName: string;
  author: PullRequestAuthor;
  headBranch: string;
  baseBranch: string;
  headSha: string;
  baseSha: string;
  state: PRState;
  createdAtMin: number;
  updatedMin: number;
  lastActivityMin: number;
  mergedAtMin?: number;
  ciStatus: CIStatus;
  reviewStatus: AIReviewStatus;
  risk: RiskLevel;
  riskScore: number;
  commits: number;
  labels: string[];
  source?: "github" | "remediation";
  remediationJobId?: string;
  files: FileSeed[];
  findings: FindingSeed[];
  run: {
    status?: AIReviewStatus;
    startedMin: number;
    durationMs: number;
    confidence: number;
    summary: string;
    areas: string[];
    blastRadius: string;
    riskNotes: string[];
    mergeRationale: string;
    factors: MergeRiskFactor[];
    positives: string[];
    nextSteps: string[];
    deterministicRules: { ran: number; findings: number };
    modelProvider: string;
    model: string;
  };
  specialistOverrides?: Partial<Record<SpecialistId, SpecialistOverride>>;
}

const DEFAULT_STATUS_BY_SPECIALIST: Record<SpecialistId, SpecialistStatus> = {
  security: "completed",
  correctness: "completed",
  reliability: "completed",
  performance: "completed",
  testing: "completed",
};

function specialistStatus(
  id: SpecialistId,
  runStatus: AIReviewStatus,
  override: SpecialistOverride | undefined,
  index: number
): SpecialistStatus {
  if (override?.status) return override.status;
  if (runStatus === "skipped") return "skipped";
  if (runStatus === "queued") return "queued";
  if (runStatus === "failed") return index === 0 ? "failed" : "skipped";
  if (runStatus === "running") {
    if (index < 2) return "completed";
    if (index === 2) return "running";
    return "queued";
  }
  return DEFAULT_STATUS_BY_SPECIALIST[id];
}

function specialistSummary(
  def: (typeof SPECIALIST_DEFINITIONS)[number],
  status: SpecialistStatus,
  count: number,
  runStatus: AIReviewStatus
): string {
  if (status === "skipped") {
    return runStatus === "skipped"
      ? "Skipped — AI review was not run for this pull request."
      : "Skipped — no eligible changes for this specialist.";
  }
  if (status === "queued") return "Queued — waiting for a model call budget slot.";
  if (status === "running") return `Running — analyzing ${def.label.toLowerCase()} signals in the changed code.`;
  if (status === "failed") return "Failed — provider call did not complete.";
  if (count === 0) return `No ${def.label.toLowerCase()} issues found in the changed code.`;
  return `${count} ${def.label.toLowerCase()} finding${count === 1 ? "" : "s"} in the changed code.`;
}

function buildLines(seed: FileSeed): DiffLine[] {
  return parseUnifiedDiff(seed.diff);
}

export function buildReviewDetail(seed: ReviewSeed): PRReviewDetail {
  const runStatus = seed.run.status ?? seed.reviewStatus;

  const files: PRFileDiff[] = seed.files.map((file) => {
    const lines = buildLines(file);
    const stats = countDiffStats(lines);
    return {
      path: file.path,
      status: file.status ?? "modified",
      language: languageFromPath(file.path),
      additions: stats.additions,
      deletions: stats.deletions,
      summary: file.summary,
      lines,
    };
  });

  const filesByPath = new Map(files.map((file) => [file.path, file]));
  const startedAt = minutesAgo(seed.run.startedMin);

  const findings: ReviewFinding[] = seed.findings.map((finding, index) => {
    const diff = filesByPath.get(finding.path);
    let startLine = 1;
    let endLine = 1;
    if (diff) {
      const start = findLineByAnchor(diff.lines, finding.anchor);
      if (start !== null) startLine = start;
      const end = finding.anchorEnd ? findLineByAnchor(diff.lines, finding.anchorEnd) : null;
      endLine = end !== null ? Math.max(end, startLine) : startLine;
    }
    const specialist: SpecialistId = finding.specialist ?? (finding.category === "maintainability" ? "correctness" : finding.category);
    const createdAt = addMs(startedAt, 1800 + index * 900);
    return {
      id: finding.id,
      fingerprint: stableHex(`${seed.repositoryFullName}|${finding.ruleId}|${finding.path}|${finding.anchor}`),
      ruleId: finding.ruleId,
      title: finding.title,
      message: finding.message,
      whyItMatters: finding.whyItMatters,
      severity: finding.severity,
      confidence: finding.confidence,
      category: finding.category,
      specialist,
      path: finding.path,
      startLine,
      endLine,
      evidence: finding.evidence,
      recommendation: finding.recommendation,
      suggestedPatch: finding.suggestedPatch,
      source: finding.source ?? "ai",
      resolution: "open" as FindingResolution,
      comments: [],
      createdAt,
    };
  });

  const specialists: ReviewSpecialist[] = SPECIALIST_DEFINITIONS.map((def, index) => {
    const override = seed.specialistOverrides?.[def.id];
    const status = specialistStatus(def.id, runStatus, override, index);
    const own = findings.filter((finding) => finding.specialist === def.id);
    const baseDuration = 4200 + index * 700 + own.length * 1400 + files.length * 240;
    const durationMs =
      override?.durationMs ??
      (status === "completed" ? baseDuration : status === "running" ? Math.round(seed.run.durationMs * 0.62) : 0);
    const tokens =
      status === "completed"
        ? {
            inputTokens: 4200 + files.length * 950 + own.length * 640,
            outputTokens: 380 + own.length * 210,
          }
        : status === "running"
          ? {
              inputTokens: 3100 + files.length * 480,
              outputTokens: 190 + own.length * 120,
            }
          : { inputTokens: 0, outputTokens: 0 };
    const confidence =
      override?.confidence ??
      (status === "completed" ? Math.min(0.96, 0.76 + ((index * 7 + own.length * 5) % 19) / 100) : 0);
    return {
      id: def.id,
      label: def.label,
      description: def.description,
      status,
      findingCount: own.length,
      durationMs,
      confidence,
      provider: def.provider,
      model: def.model,
      inputTokens: tokens.inputTokens,
      outputTokens: tokens.outputTokens,
      summary: override?.summary ?? specialistSummary(def, status, own.length, runStatus),
    };
  });

  const additions = files.reduce((total, file) => total + file.additions, 0);
  const deletions = files.reduce((total, file) => total + file.deletions, 0);
  const completedSpecialists = specialists.filter((specialist) => specialist.status === "completed");
  const usedSpecialists =
    runStatus === "completed"
      ? specialists
      : completedSpecialists.length > 0
        ? completedSpecialists
        : [];
  const inputTokens = usedSpecialists.reduce((total, specialist) => total + specialist.inputTokens, 0);
  const outputTokens = usedSpecialists.reduce((total, specialist) => total + specialist.outputTokens, 0);
  const calls =
    runStatus === "completed"
      ? specialists.length
      : runStatus === "running"
        ? completedSpecialists.length + 1
        : completedSpecialists.length;

  const completedAt =
    runStatus === "completed"
      ? addMs(startedAt, seed.run.durationMs)
      : runStatus === "skipped"
        ? addMs(startedAt, 40)
        : null;

  const pullRequest: PullRequest = {
    id: seed.id,
    number: seed.number,
    title: seed.title,
    description: seed.description,
    repositoryId: seed.repositoryId,
    repositoryFullName: seed.repositoryFullName,
    author: seed.author,
    headBranch: seed.headBranch,
    baseBranch: seed.baseBranch,
    headSha: seed.headSha,
    baseSha: seed.baseSha,
    state: seed.state,
    additions,
    deletions,
    changedFiles: files.length,
    commits: seed.commits,
    createdAt: minutesAgo(seed.createdAtMin),
    updatedAt: minutesAgo(seed.updatedMin),
    lastActivityAt: minutesAgo(seed.lastActivityMin),
    ciStatus: seed.ciStatus,
    reviewStatus: seed.reviewStatus,
    risk: seed.risk,
    riskScore: seed.riskScore,
    htmlUrl: `https://github.com/${seed.repositoryFullName}/pull/${seed.number}`,
    labels: seed.labels,
    mergedAt: seed.mergedAtMin !== undefined ? minutesAgo(seed.mergedAtMin) : null,
    source: seed.source ?? "github",
    remediationJobId: seed.remediationJobId,
  };

  return {
    pullRequest,
    run: {
      id: `review-pr-${seed.number}`,
      status: runStatus,
      startedAt,
      completedAt,
      durationMs: runStatus === "running" ? seed.run.durationMs : seed.run.durationMs,
      confidence: seed.run.confidence,
      summary: seed.run.summary,
      changeImpact: {
        areas: seed.run.areas,
        blastRadius: seed.run.blastRadius,
        filesImpacted: files.length,
        riskNotes: seed.run.riskNotes,
      },
      mergeRisk: {
        level: seed.risk,
        score: seed.riskScore,
        rationale: seed.run.mergeRationale,
        factors: seed.run.factors,
      },
      positives: seed.run.positives,
      nextSteps: seed.run.nextSteps,
      specialists,
      findings,
      files,
      modelUsage: {
        provider: seed.run.modelProvider,
        model: seed.run.model,
        calls,
        inputTokens,
        outputTokens,
        latencyMs: Math.round(seed.run.durationMs * (runStatus === "running" ? 0.58 : 0.82)),
      },
      deterministicRules: seed.run.deterministicRules,
    },
  };
}

export function toReviewRunSummary(detail: PRReviewDetail): ReviewRunSummary {
  const { pullRequest: pr, run } = detail;
  const bySeverity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const finding of run.findings) {
    bySeverity[finding.severity] += 1;
  }
  return {
    id: run.id,
    pullRequestId: pr.id,
    pullRequestNumber: pr.number,
    title: pr.title,
    repositoryId: pr.repositoryId,
    repositoryFullName: pr.repositoryFullName,
    author: pr.author.name,
    status: run.status,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    durationMs: run.durationMs,
    specialistsCompleted: run.specialists.filter((s) => s.status === "completed").length,
    specialistsTotal: run.specialists.length,
    findings: run.findings.length,
    findingsBySeverity: bySeverity,
    inputTokens: run.modelUsage.inputTokens,
    outputTokens: run.modelUsage.outputTokens,
    confidence: run.confidence,
    mergeRisk: run.mergeRisk.level,
  };
}

export function riskLevelFromScore(score: number): RiskLevel {
  if (score >= 80) return "critical";
  if (score >= 60) return "high";
  if (score >= 35) return "medium";
  return "low";
}
