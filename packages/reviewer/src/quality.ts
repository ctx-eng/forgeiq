import type { ReviewSpecialist } from "./types.js";

export interface GoldenReviewFinding {
  ruleId?: string;
  title?: string;
  evidence?: string;
  category: string;
  line?: number;
  falsePositiveLabel?: boolean;
}

export type GoldenReviewSplit = "development" | "heldout";

export interface GoldenReviewCase {
  id: string;
  specialist: ReviewSpecialist;
  source: string;
  expectedFindings: GoldenReviewFinding[];
  falsePositiveLabels?: GoldenReviewFinding[];
  /**
   * Corpus partition. "development" cases may inform prompt/provider tuning;
   * "heldout" cases must stay untouched by tuning and are reserved for release
   * evaluation. Cases without a split are treated as "development".
   */
  split?: GoldenReviewSplit;
  /** How the labels were produced, e.g. "synthetic-baseline" or "synthetic-agent-authored". */
  provenance?: string;
}

export interface QualityMetrics {
  specialist: ReviewSpecialist;
  /** Corpus cases with at least one expected finding. */
  positiveCases: number;
  /** Corpus cases with no expected findings (hard negatives / false-positive probes). */
  negativeCases: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  precision: number | null;
  recall: number | null;
}

export interface GoldenReviewResult {
  categories: QualityMetrics[];
  aggregate: Omit<QualityMetrics, "specialist">;
}

export interface SpecialistReviewResult {
  specialist: ReviewSpecialist;
  findings: unknown[];
  caseId?: string;
}

export interface ReviewQualityThresholds {
  minimumPrecision: number;
  minimumRecall: number;
  maximumFalsePositives: number;
}

export interface QualityGateResult {
  passed: boolean;
  failures: string[];
}

export const RELEASE_QUALITY_THRESHOLDS: Readonly<ReviewQualityThresholds> = Object.freeze({
  minimumPrecision: 0.8,
  minimumRecall: 0.8,
  maximumFalsePositives: 1
});

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalized(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function findingMatches(expected: GoldenReviewFinding, actual: Record<string, unknown>): boolean {
  if (normalized(expected.category) && normalized(actual.category) !== normalized(expected.category)) return false;
  if (expected.ruleId && normalized(actual.ruleId) !== normalized(expected.ruleId)) return false;
  if (typeof expected.line === "number" && actual.line !== expected.line) return false;
  if (expected.title && normalized(actual.title) !== normalized(expected.title)) return false;
  if (expected.evidence) {
    const actualEvidence = normalized(actual.evidence);
    const expectedEvidence = normalized(expected.evidence);
    if (!actualEvidence.includes(expectedEvidence) && !expectedEvidence.includes(actualEvidence)) return false;
  }
  return true;
}

function safeRatio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

export function calculateQualityMetrics(
  corpus: readonly GoldenReviewCase[],
  reviewResults: readonly SpecialistReviewResult[]
): GoldenReviewResult {
  const specialists: ReviewSpecialist[] = ["security", "correctness", "reliability", "performance", "testing"];
  const categories: QualityMetrics[] = [];
  let aggregateTp = 0;
  let aggregateFp = 0;
  let aggregateFn = 0;
  let aggregatePositiveCases = 0;
  let aggregateNegativeCases = 0;

  for (const specialist of specialists) {
    const cases = corpus.filter((entry) => entry.specialist === specialist);
    const specialistResults = reviewResults
      .filter((entry) => entry.specialist === specialist)
    const caseAware = specialistResults.some((entry) => typeof entry.caseId === "string");
    const actualFindings = specialistResults
      .filter((entry) => !caseAware || entry.caseId === undefined)
      .flatMap((entry) => entry.findings)
      .filter(record);
    let truePositives = 0;
    let falsePositives = 0;
    let falseNegatives = 0;

    if (caseAware) {
      const unmatchedCaseIds = new Set(specialistResults
        .filter((entry) => typeof entry.caseId === "string")
        .map((entry) => entry.caseId as string));
      for (const entry of cases) {
        const findings = specialistResults
          .filter((result) => result.caseId === entry.id)
          .flatMap((result) => result.findings)
          .filter(record);
        unmatchedCaseIds.delete(entry.id);
        const unmatched = [...findings];

        for (const expected of entry.expectedFindings) {
          const matchIndex = unmatched.findIndex((actual) => findingMatches(expected, actual));
          if (matchIndex >= 0) {
            truePositives += 1;
            unmatched.splice(matchIndex, 1);
          } else {
            falseNegatives += 1;
          }
        }

        for (const falsePositive of entry.falsePositiveLabels ?? []) {
          const matchIndex = unmatched.findIndex((actual) => findingMatches(falsePositive, actual));
          if (matchIndex >= 0) {
            falsePositives += 1;
            unmatched.splice(matchIndex, 1);
          }
        }
        falsePositives += unmatched.length;
      }
      for (const caseId of unmatchedCaseIds) {
        falsePositives += specialistResults
          .filter((result) => result.caseId === caseId)
          .flatMap((result) => result.findings)
          .filter(record).length;
      }
      falsePositives += actualFindings.length;
    } else {
      const unmatched = [...actualFindings];

      for (const entry of cases) {
        for (const expected of entry.expectedFindings) {
          const matchIndex = unmatched.findIndex((actual) => findingMatches(expected, actual));
          if (matchIndex >= 0) {
            truePositives += 1;
            unmatched.splice(matchIndex, 1);
          } else {
            falseNegatives += 1;
          }
        }

        for (const falsePositive of entry.falsePositiveLabels ?? []) {
          const matchIndex = unmatched.findIndex((actual) => findingMatches(falsePositive, actual));
          if (matchIndex >= 0) {
            falsePositives += 1;
            unmatched.splice(matchIndex, 1);
          }
        }
      }
      falsePositives += unmatched.length;
    }
    const positiveCases = cases.filter((entry) => entry.expectedFindings.length > 0).length;
    const negativeCases = cases.length - positiveCases;
    const metrics: QualityMetrics = {
      specialist,
      positiveCases,
      negativeCases,
      truePositives,
      falsePositives,
      falseNegatives,
      precision: safeRatio(truePositives, truePositives + falsePositives),
      recall: safeRatio(truePositives, truePositives + falseNegatives)
    };
    categories.push(metrics);
    aggregateTp += truePositives;
    aggregateFp += falsePositives;
    aggregateFn += falseNegatives;
    aggregatePositiveCases += positiveCases;
    aggregateNegativeCases += negativeCases;
  }

  return {
    categories,
    aggregate: {
      positiveCases: aggregatePositiveCases,
      negativeCases: aggregateNegativeCases,
      truePositives: aggregateTp,
      falsePositives: aggregateFp,
      falseNegatives: aggregateFn,
      precision: safeRatio(aggregateTp, aggregateTp + aggregateFp),
      recall: safeRatio(aggregateTp, aggregateTp + aggregateFn)
    }
  };
}

export function formatQualityReport(result: GoldenReviewResult): string {
  const format = (value: number | null): string => value === null ? "n/a" : `${(value * 100).toFixed(1)}%`;
  const lines = ["ForgeIQ review quality report", ""];
  for (const metric of result.categories) {
    lines.push(
      `${metric.specialist}: cases=${metric.positiveCases + metric.negativeCases} (positive=${metric.positiveCases} negative=${metric.negativeCases}) precision=${format(metric.precision)} recall=${format(metric.recall)} false_positives=${metric.falsePositives} tp=${metric.truePositives} fn=${metric.falseNegatives}`
    );
  }
  lines.push(
    `aggregate: cases=${result.aggregate.positiveCases + result.aggregate.negativeCases} (positive=${result.aggregate.positiveCases} negative=${result.aggregate.negativeCases}) precision=${format(result.aggregate.precision)} recall=${format(result.aggregate.recall)} false_positives=${result.aggregate.falsePositives}`
  );
  return lines.join("\n");
}

export function evaluateQualityGate(
  result: GoldenReviewResult,
  thresholds: ReviewQualityThresholds = RELEASE_QUALITY_THRESHOLDS
): QualityGateResult {
  if (!Number.isFinite(thresholds.minimumPrecision) || thresholds.minimumPrecision < 0 || thresholds.minimumPrecision > 1 ||
      !Number.isFinite(thresholds.minimumRecall) || thresholds.minimumRecall < 0 || thresholds.minimumRecall > 1 ||
      !Number.isSafeInteger(thresholds.maximumFalsePositives) || thresholds.maximumFalsePositives < 0) {
    throw new Error("Review quality thresholds must contain precision/recall rates from 0 to 1 and a non-negative integer false-positive limit.");
  }

  const failures: string[] = [];
  for (const metric of result.categories) {
    if (metric.precision === null || metric.precision < thresholds.minimumPrecision) {
      failures.push(`${metric.specialist} precision is ${metric.precision === null ? "n/a" : `${(metric.precision * 100).toFixed(1)}%`} (minimum ${(thresholds.minimumPrecision * 100).toFixed(1)}%)`);
    }
    if (metric.recall === null || metric.recall < thresholds.minimumRecall) {
      failures.push(`${metric.specialist} recall is ${metric.recall === null ? "n/a" : `${(metric.recall * 100).toFixed(1)}%`} (minimum ${(thresholds.minimumRecall * 100).toFixed(1)}%)`);
    }
    if (metric.falsePositives > thresholds.maximumFalsePositives) {
      failures.push(`${metric.specialist} false positives are ${metric.falsePositives} (maximum ${thresholds.maximumFalsePositives})`);
    }
  }
  if (result.aggregate.precision === null || result.aggregate.precision < thresholds.minimumPrecision) {
    failures.push(`aggregate precision is ${result.aggregate.precision === null ? "n/a" : `${(result.aggregate.precision * 100).toFixed(1)}%`} (minimum ${(thresholds.minimumPrecision * 100).toFixed(1)}%)`);
  }
  if (result.aggregate.recall === null || result.aggregate.recall < thresholds.minimumRecall) {
    failures.push(`aggregate recall is ${result.aggregate.recall === null ? "n/a" : `${(result.aggregate.recall * 100).toFixed(1)}%`} (minimum ${(thresholds.minimumRecall * 100).toFixed(1)}%)`);
  }
  if (result.aggregate.falsePositives > thresholds.maximumFalsePositives) {
    failures.push(`aggregate false positives are ${result.aggregate.falsePositives} (maximum ${thresholds.maximumFalsePositives})`);
  }
  return { passed: failures.length === 0, failures };
}

type MetricCounts = Pick<QualityMetrics, "positiveCases" | "negativeCases" | "truePositives" | "falsePositives" | "falseNegatives" | "precision" | "recall">;

export interface QualityComparisonDelta {
  /** candidate minus baseline; null when either side has no evaluable denominator. */
  precision: number | null;
  recall: number | null;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  positiveCases: number;
  negativeCases: number;
}

export interface QualityComparisonEntry {
  key: ReviewSpecialist | "aggregate";
  baseline: MetricCounts | null;
  candidate: MetricCounts | null;
  delta: QualityComparisonDelta;
}

export interface QualityComparison {
  entries: QualityComparisonEntry[];
  /** Human-readable regression notes for specialists/aggregate that got worse. */
  regressions: string[];
}

function metricDelta(baseline: MetricCounts | null, candidate: MetricCounts | null): QualityComparisonDelta {
  const rate = (pick: (m: MetricCounts) => number | null): number | null => {
    if (!baseline || !candidate) return null;
    const before = pick(baseline);
    const after = pick(candidate);
    return before === null || after === null ? null : after - before;
  };
  return {
    precision: rate((m) => m.precision),
    recall: rate((m) => m.recall),
    truePositives: (candidate?.truePositives ?? 0) - (baseline?.truePositives ?? 0),
    falsePositives: (candidate?.falsePositives ?? 0) - (baseline?.falsePositives ?? 0),
    falseNegatives: (candidate?.falseNegatives ?? 0) - (baseline?.falseNegatives ?? 0),
    positiveCases: (candidate?.positiveCases ?? 0) - (baseline?.positiveCases ?? 0),
    negativeCases: (candidate?.negativeCases ?? 0) - (baseline?.negativeCases ?? 0)
  };
}

/**
 * Compares two quality reports (for example baseline vs candidate model,
 * provider or prompt versions evaluated on the same corpus). Rates that lack a
 * denominator on either side produce null deltas rather than fabricated values.
 */
export function compareQualityResults(baseline: GoldenReviewResult, candidate: GoldenReviewResult): QualityComparison {
  const baselineByKey = new Map<ReviewSpecialist | "aggregate", MetricCounts | null>([
    ...baseline.categories.map((m) => [m.specialist, m] as const),
    ["aggregate", baseline.aggregate] as const
  ]);
  const candidateByKey = new Map<ReviewSpecialist | "aggregate", MetricCounts | null>([
    ...candidate.categories.map((m) => [m.specialist, m] as const),
    ["aggregate", candidate.aggregate] as const
  ]);
  const keys: Array<ReviewSpecialist | "aggregate"> = [...["security", "correctness", "reliability", "performance", "testing"] as const, "aggregate"];
  const entries = keys.map((key) => {
    const before = baselineByKey.get(key) ?? null;
    const after = candidateByKey.get(key) ?? null;
    return { key, baseline: before, candidate: after, delta: metricDelta(before, after) };
  });
  const regressions: string[] = [];
  for (const entry of entries) {
    const notes: string[] = [];
    if (entry.delta.precision !== null && entry.delta.precision < 0) notes.push(`precision ${entry.delta.precision * 100 >= 0 ? "+" : ""}${(entry.delta.precision * 100).toFixed(1)}pp`);
    if (entry.delta.recall !== null && entry.delta.recall < 0) notes.push(`recall ${entry.delta.recall * 100 >= 0 ? "+" : ""}${(entry.delta.recall * 100).toFixed(1)}pp`);
    if (entry.delta.falsePositives > 0) notes.push(`false positives +${entry.delta.falsePositives}`);
    if (entry.delta.falseNegatives > 0) notes.push(`false negatives +${entry.delta.falseNegatives}`);
    if (notes.length > 0) regressions.push(`${entry.key}: ${notes.join(", ")}`);
  }
  return { entries, regressions };
}

export function formatQualityComparison(comparison: QualityComparison): string {
  const format = (value: number | null): string => value === null ? "n/a" : `${(value * 100).toFixed(1)}%`;
  const formatDelta = (value: number | null): string => value === null ? "n/a" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}pp`;
  const lines = ["ForgeIQ review quality comparison (baseline → candidate)", ""];
  for (const entry of comparison.entries) {
    const before = entry.baseline;
    const after = entry.candidate;
    lines.push(
      `${entry.key}: cases ${before ? before.positiveCases + before.negativeCases : "n/a"} → ${after ? after.positiveCases + after.negativeCases : "n/a"}` +
      ` | precision ${format(before?.precision ?? null)} → ${format(after?.precision ?? null)} (${formatDelta(entry.delta.precision)})` +
      ` | recall ${format(before?.recall ?? null)} → ${format(after?.recall ?? null)} (${formatDelta(entry.delta.recall)})` +
      ` | fp ${before?.falsePositives ?? "n/a"} → ${after?.falsePositives ?? "n/a"} (${entry.delta.falsePositives >= 0 ? "+" : ""}${entry.delta.falsePositives})` +
      ` | fn ${before?.falseNegatives ?? "n/a"} → ${after?.falseNegatives ?? "n/a"} (${entry.delta.falseNegatives >= 0 ? "+" : ""}${entry.delta.falseNegatives})`
    );
  }
  lines.push("", comparison.regressions.length > 0 ? `regressions:\n${comparison.regressions.map((line) => `- ${line}`).join("\n")}` : "regressions: none");
  return lines.join("\n");
}
