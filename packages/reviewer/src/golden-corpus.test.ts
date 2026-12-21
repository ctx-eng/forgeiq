import assert from "node:assert/strict";
import test from "node:test";
import { GOLDEN_REVIEW_CORPUS, selectGoldenReviewCorpus } from "./golden-corpus.js";
import { calculateQualityMetrics, formatQualityReport, type GoldenReviewCase } from "./quality.js";

const SPECIALISTS = ["security", "correctness", "reliability", "performance", "testing"] as const;

test("golden corpus has unique ids, valid specialists, and well-formed findings", () => {
  const ids = new Set<string>();
  for (const entry of GOLDEN_REVIEW_CORPUS) {
    assert.ok(!ids.has(entry.id), `duplicate corpus id: ${entry.id}`);
    ids.add(entry.id);
    assert.ok(SPECIALISTS.includes(entry.specialist), `invalid specialist: ${entry.specialist}`);
    assert.ok(entry.source.trim().length > 0, `empty source: ${entry.id}`);
    assert.ok(Array.isArray(entry.expectedFindings), `missing expectedFindings: ${entry.id}`);
    for (const finding of [...entry.expectedFindings, ...(entry.falsePositiveLabels ?? [])]) {
      assert.ok(typeof finding.category === "string" && finding.category.length > 0, `finding without category: ${entry.id}`);
    }
    assert.ok(entry.split === undefined || entry.split === "development" || entry.split === "heldout", `invalid split: ${entry.id}`);
  }
});

test("golden corpus covers every specialist with positive and negative cases in both splits", () => {
  for (const specialist of SPECIALISTS) {
    const cases = GOLDEN_REVIEW_CORPUS.filter((entry) => entry.specialist === specialist);
    const positive = cases.filter((entry) => entry.expectedFindings.length > 0);
    const negative = cases.filter((entry) => entry.expectedFindings.length === 0);
    assert.ok(positive.length >= 20, `${specialist} needs at least 20 positive cases`);
    assert.ok(negative.length >= 20, `${specialist} needs at least 20 negative cases`);
    for (const split of ["development", "heldout"] as const) {
      const splitCases = cases.filter((entry) => (entry.split ?? "development") === split);
      assert.ok(splitCases.length > 0, `${specialist} has no ${split} cases`);
    }
  }
});

test("selectGoldenReviewCorpus partitions cases and treats untagged cases as development", () => {
  const development = selectGoldenReviewCorpus("development");
  const heldout = selectGoldenReviewCorpus("heldout");
  assert.ok(development.length > 0);
  assert.ok(heldout.length > 0);
  assert.equal(development.length + heldout.length, GOLDEN_REVIEW_CORPUS.length);
  assert.ok(development.every((entry) => (entry.split ?? "development") === "development"));
  assert.ok(heldout.every((entry) => entry.split === "heldout"));
});

test("quality metrics report per-specialist case denominators", () => {
  const corpus: GoldenReviewCase[] = [{
    id: "only",
    specialist: "security",
    source: "example",
    expectedFindings: [{ category: "security" }]
  }, {
    id: "hard-negative",
    specialist: "security",
    source: "example",
    expectedFindings: []
  }];
  const result = calculateQualityMetrics(corpus, [{ specialist: "security", findings: [] }]);
  const security = result.categories.find((metric) => metric.specialist === "security");
  assert.equal(security?.positiveCases, 1);
  assert.equal(security?.negativeCases, 1);
  assert.match(formatQualityReport(result), /security: cases=2 \(positive=1 negative=1\)/);
});
