import type { GoldenReviewCase } from "./quality.js";

export const GOLDEN_REVIEW_CORPUS: readonly GoldenReviewCase[] = [
  {
    id: "security-interpolated-sql",
    specialist: "security",
    source: "export function findUser(id: string) { return `SELECT * FROM users WHERE id = '${id}'`; }",
    expectedFindings: [{ ruleId: "ai/interpolated-sql", title: "Interpolated SQL", evidence: "SELECT * FROM users", category: "security", line: 1 }]
  },
  {
    id: "security-false-positive-sanitized-input",
    specialist: "security",
    source: "export function allowed(value: string) { return value.replace(/[^a-z]/gi, \"\"); }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Dynamic input", evidence: "replace(/[^a-z]/gi", category: "security", line: 1 }]
  },
  {
    id: "correctness-divide-before-check",
    specialist: "correctness",
    source: "export function average(total: number, count: number) { return total / count; }",
    expectedFindings: [{ title: "Missing zero-count guard", evidence: "total / count", category: "correctness", line: 1 }]
  },
  {
    id: "correctness-idempotent-normalization",
    specialist: "correctness",
    source: "export function normalize(value: string) { return value.trim().toLowerCase(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Normalization changes identifiers", evidence: "value.trim()", category: "correctness", line: 1 }]
  },
  {
    id: "reliability-empty-catch",
    specialist: "reliability",
    source: "export async function load() { try { await fetch(\"/sample\"); } catch {} }",
    expectedFindings: [{ ruleId: "ai/empty-catch", evidence: "catch {}", category: "reliability", line: 1 }]
  },
  {
    id: "reliability-successful-retry",
    specialist: "reliability",
    source: "export async function load(retry: () => Promise<Response>) { return retry(); }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Missing retry loop", evidence: "return retry()", category: "reliability", line: 1 }]
  },
  {
    id: "performance-unbounded-loop",
    specialist: "performance",
    source: "export function expand(values: string[]) { while (true) { values.push(\"item\"); } }",
    expectedFindings: [{ title: "Unbounded loop", evidence: "while (true)", category: "performance", line: 1 }]
  },
  {
    id: "performance-cached-result",
    specialist: "performance",
    source: "export function first(values: readonly string[]) { return values[0]; }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Repeated array access", evidence: "values[0]", category: "performance", line: 1 }]
  },
  {
    id: "testing-missing-error-test",
    specialist: "testing",
    source: "export function parse(input: string) { if (!input) throw new Error(\"missing\"); return input; }",
    expectedFindings: [{ title: "Missing error-path test", evidence: "throw new Error", category: "testing", line: 1 }]
  },
  {
    id: "testing-present-error-test",
    specialist: "testing",
    source: "export function parse(input: string) { return input || \"fallback\"; }",
    expectedFindings: [],
    falsePositiveLabels: [{ title: "Missing coverage for thrown errors", evidence: "return input ||", category: "testing", line: 1 }]
  }
];
