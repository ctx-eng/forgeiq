import type { ReviewSpecialist } from "./types.js";

export interface GoldenReviewFinding {
  ruleId?: string;
  title?: string;
  evidence?: string;
  category: string;
  line?: number;
  falsePositiveLabel?: boolean;
}

export interface GoldenReviewCase {
  id: string;
  specialist: ReviewSpecialist;
  source: string;
  expectedFindings: GoldenReviewFinding[];
  falsePositiveLabels?: GoldenReviewFinding[];
}

export interface QualityMetrics {
  specialist: ReviewSpecialist;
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
}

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

  for (const specialist of specialists) {
    const cases = corpus.filter((entry) => entry.specialist === specialist);
    const actualFindings = reviewResults
      .filter((entry) => entry.specialist === specialist)
      .flatMap((entry) => entry.findings)
      .filter(record);
    let truePositives = 0;
    let falsePositives = 0;
    let falseNegatives = 0;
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
    const metrics: QualityMetrics = {
      specialist,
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
  }

  return {
    categories,
    aggregate: {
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
      `${metric.specialist}: precision=${format(metric.precision)} recall=${format(metric.recall)} false_positives=${metric.falsePositives} tp=${metric.truePositives} fn=${metric.falseNegatives}`
    );
  }
  lines.push(
    `aggregate: precision=${format(result.aggregate.precision)} recall=${format(result.aggregate.recall)} false_positives=${result.aggregate.falsePositives}`
  );
  return lines.join("\n");
}
