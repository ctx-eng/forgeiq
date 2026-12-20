import test from "node:test";
import assert from "node:assert/strict";
import { calculateQualityMetrics } from "./quality.js";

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
