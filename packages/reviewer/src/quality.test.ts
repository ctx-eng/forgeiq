import test from "node:test";
import assert from "node:assert/strict";
import { calculateQualityMetrics, evaluateQualityGate, RELEASE_QUALITY_THRESHOLDS } from "./quality.js";

test("reports precision, recall and false positives per specialist", () => {
  const corpus = [{
    id: "security",
    specialist: "security" as const,
    source: "example",
    expectedFindings: [{ evidence: "query(id)", category: "security" }],
    falsePositiveLabels: [{ evidence: "trim()", category: "security" }]
  }];
  const result = calculateQualityMetrics(corpus, [{
    specialist: "security",
    findings: [
      { evidence: "query(id)", category: "security" },
      { evidence: "trim()", category: "security" }
    ]
  }]);
  const security = result.categories.find((metric) => metric.specialist === "security");
  assert.equal(security?.truePositives, 1);
  assert.equal(security?.falsePositives, 1);
  assert.equal(security?.precision, 0.5);
  assert.equal(security?.recall, 1);
});

test("counts unmatched predictions as false positives and missing findings as false negatives", () => {
  const corpus = [{
    id: "testing",
    specialist: "testing" as const,
    source: "example",
    expectedFindings: [
      { evidence: "missing-expected", category: "testing" },
      { evidence: "present-expected", category: "testing" }
    ]
  }];
  const result = calculateQualityMetrics(corpus, [{
    specialist: "testing",
    findings: [
      { evidence: "present-expected", category: "testing" },
      { evidence: "hallucinated", category: "testing" }
    ]
  }]);
  const testing = result.categories.find((metric) => metric.specialist === "testing");
  assert.equal(testing?.truePositives, 1);
  assert.equal(testing?.falsePositives, 1);
  assert.equal(testing?.falseNegatives, 1);
  assert.equal(testing?.precision, 0.5);
  assert.equal(testing?.recall, 0.5);
});

test("enforces the documented release quality thresholds", () => {
  const corpus = [{
    id: "security",
    specialist: "security" as const,
    source: "example",
    expectedFindings: [{ category: "security" }]
  }];
  const passing = calculateQualityMetrics(corpus, [{
    specialist: "security",
    findings: [{ category: "security" }]
  }]);
  assert.equal(evaluateQualityGate(passing).passed, false);

  const complete = calculateQualityMetrics(
    ["security", "correctness", "reliability", "performance", "testing"].map((specialist) => ({
      id: specialist,
      specialist: specialist as "security" | "correctness" | "reliability" | "performance" | "testing",
      source: "example",
      expectedFindings: [{ category: specialist }]
    })),
    ["security", "correctness", "reliability", "performance", "testing"].map((specialist) => ({
      specialist: specialist as "security" | "correctness" | "reliability" | "performance" | "testing",
      findings: [{ category: specialist }]
    }))
  );
  assert.deepEqual(evaluateQualityGate(complete), { passed: true, failures: [] });
  assert.equal(RELEASE_QUALITY_THRESHOLDS.minimumPrecision, 0.8);
  assert.equal(RELEASE_QUALITY_THRESHOLDS.minimumRecall, 0.8);
  assert.equal(RELEASE_QUALITY_THRESHOLDS.maximumFalsePositives, 1);
});

test("matches live findings only to the corresponding fixture case", () => {
  const corpus = [{
    id: "case-a",
    specialist: "security" as const,
    source: "example",
    expectedFindings: [{ evidence: "finding-a", category: "security" }]
  }, {
    id: "case-b",
    specialist: "security" as const,
    source: "example",
    expectedFindings: [{ evidence: "finding-b", category: "security" }]
  }];
  const result = calculateQualityMetrics(corpus, [{
    specialist: "security",
    caseId: "case-a",
    findings: [{ evidence: "finding-b", category: "security" }]
  }, {
    specialist: "security",
    caseId: "case-b",
    findings: []
  }]);
  const security = result.categories.find((metric) => metric.specialist === "security");
  assert.equal(security?.truePositives, 0);
  assert.equal(security?.falsePositives, 1);
  assert.equal(security?.falseNegatives, 2);
});
