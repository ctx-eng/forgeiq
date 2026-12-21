import { readFile, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import {
  AnthropicReviewProvider,
  GeminiReviewProvider,
  GOLDEN_REVIEW_CORPUS,
  OpenAICompatibleReviewProvider,
  OpenAIResponsesReviewProvider,
  calculateQualityMetrics,
  evaluateQualityGate,
  formatQualityReport,
  redactSecretsFromSource,
  RELEASE_QUALITY_THRESHOLDS,
  selectGoldenReviewCorpus
} from "../dist/index.js";

if (process.env.FORGEIQ_LIVE_SMOKE !== "1") {
  throw new Error("Live smoke tests are disabled. Set FORGEIQ_LIVE_SMOKE=1 to opt in.");
}

const account = process.env.FORGEIQ_LIVE_ACCOUNT;
const model = process.env.FORGEIQ_MODEL;
const providerName = process.env.FORGEIQ_LIVE_PROVIDER?.trim() || "openai-compatible";
const defaultKeyEnv = providerName === "anthropic"
  ? "ANTHROPIC_API_KEY"
  : providerName === "gemini"
    ? "GEMINI_API_KEY"
    : "OPENAI_API_KEY";
const keyEnv = process.env.FORGEIQ_LIVE_KEY_ENV ?? defaultKeyEnv;
const apiKey = process.env[keyEnv];
const fixturePath = process.env.FORGEIQ_LIVE_FIXTURE;
const corpusMode = process.env.FORGEIQ_LIVE_CORPUS?.trim() || "fixture";
const corpusSplit = process.env.FORGEIQ_LIVE_CORPUS_SPLIT?.trim() || "heldout";

if (!["fixture", "golden"].includes(corpusMode)) {
  throw new Error(`Unsupported FORGEIQ_LIVE_CORPUS value: ${corpusMode}`);
}
if (corpusMode === "golden" && !["development", "heldout", "all"].includes(corpusSplit)) {
  throw new Error(`Unsupported FORGEIQ_LIVE_CORPUS_SPLIT value: ${corpusSplit}`);
}

if (!account) throw new Error("FORGEIQ_LIVE_ACCOUNT is required and must name the explicitly approved account.");
if (!model) throw new Error("FORGEIQ_MODEL is required.");
if (!apiKey) throw new Error(`Environment variable ${keyEnv} is not set.`);
if (corpusMode === "fixture" && !fixturePath) {
  throw new Error("FORGEIQ_LIVE_FIXTURE must point to a redacted external JSON fixture.");
}
const structuredOutput = process.env.FORGEIQ_LIVE_STRUCTURED_OUTPUT === "json_object" ? "json_object" : "json_schema";
const gateway = process.env.FORGEIQ_LIVE_GATEWAY?.trim() || "default-openai-compatible";
const repoRootPath = await realpath(resolve(new URL("../../../", import.meta.url).pathname));
let canonicalFixturePath = null;
if (corpusMode === "fixture") {
  const resolvedFixturePath = resolve(fixturePath);
  try {
    canonicalFixturePath = await realpath(resolvedFixturePath);
  } catch {
    throw new Error("FORGEIQ_LIVE_FIXTURE could not be resolved.");
  }
  if (canonicalFixturePath === repoRootPath || canonicalFixturePath.startsWith(`${repoRootPath}/`)) {
    throw new Error("FORGEIQ_LIVE_FIXTURE must be outside the repository.");
  }
}

const parseThreshold = (name, fallback) => {
  if (process.env[name] === undefined) return fallback;
  if (process.env[name].trim() === "") throw new Error(`${name} must not be empty.`);
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) throw new Error(`${name} must be a finite number.`);
  return value;
};
const thresholds = {
  minimumPrecision: parseThreshold("FORGEIQ_MIN_LIVE_PRECISION", RELEASE_QUALITY_THRESHOLDS.minimumPrecision),
  minimumRecall: parseThreshold("FORGEIQ_MIN_LIVE_RECALL", RELEASE_QUALITY_THRESHOLDS.minimumRecall),
  maximumFalsePositives: parseThreshold("FORGEIQ_MAX_LIVE_FALSE_POSITIVES", RELEASE_QUALITY_THRESHOLDS.maximumFalsePositives)
};

let fixture;
if (corpusMode === "golden") {
  const corpusCases = corpusSplit === "all"
    ? [...GOLDEN_REVIEW_CORPUS]
    : selectGoldenReviewCorpus(corpusSplit);
  fixture = {
    cases: corpusCases.map((entry) => ({
      id: entry.id,
      specialist: entry.specialist,
      source: entry.source,
      expectedFindings: entry.expectedFindings,
      falsePositiveLabels: entry.falsePositiveLabels
    }))
  };
} else {
  try {
    fixture = JSON.parse(await readFile(canonicalFixturePath, "utf8"));
  } catch {
    throw new Error("FORGEIQ_LIVE_FIXTURE could not be read or parsed.");
  }
}
const specialists = new Set(["security", "correctness", "reliability", "performance", "testing"]);
if (!fixture || typeof fixture !== "object" || !Array.isArray(fixture.cases)) {
  throw new Error("Fixture must contain a cases array.");
}
const fixtureIds = new Set();
for (const entry of fixture.cases) {
  if (!entry || typeof entry !== "object" ||
      typeof entry.id !== "string" ||
      entry.id.trim() === "" ||
      typeof entry.source !== "string" ||
      typeof entry.specialist !== "string" ||
      !specialists.has(entry.specialist) ||
      !Array.isArray(entry.expectedFindings) ||
      (entry.falsePositiveLabels !== undefined && !Array.isArray(entry.falsePositiveLabels))) {
    throw new Error("Fixture cases must include id, source, specialist, and expectedFindings/falsePositiveLabels arrays.");
  }
  if (fixtureIds.has(entry.id)) throw new Error("Fixture case IDs must be unique.");
  fixtureIds.add(entry.id);
  for (const finding of [...entry.expectedFindings, ...(entry.falsePositiveLabels ?? [])]) {
    if (!finding || typeof finding !== "object" || typeof finding.category !== "string") {
      throw new Error("Fixture findings must include a category.");
    }
  }
}
for (const specialist of specialists) {
  if (!fixture.cases.some((entry) => entry.specialist === specialist)) {
    throw new Error(`Fixture must contain at least one case for specialist=${specialist}.`);
  }
}

const commonProviderOptions = {
  apiKey,
  model,
  baseUrl: process.env.FORGEIQ_BASE_URL,
  timeoutMs: Number(process.env.FORGEIQ_LIVE_TIMEOUT_MS ?? "45000"),
  maxRetries: Number(process.env.FORGEIQ_LIVE_MAX_RETRIES ?? "0"),
  maxOutputTokens: Number(process.env.FORGEIQ_LIVE_MAX_OUTPUT_TOKENS ?? "2500")
};
let provider;
if (providerName === "openai-responses") {
  provider = new OpenAIResponsesReviewProvider({ ...commonProviderOptions, structuredOutput });
} else if (providerName === "anthropic") {
  provider = new AnthropicReviewProvider(commonProviderOptions);
} else if (providerName === "gemini") {
  provider = new GeminiReviewProvider(commonProviderOptions);
} else if (providerName === "openai-compatible") {
  provider = new OpenAICompatibleReviewProvider({ ...commonProviderOptions, structuredOutput });
} else {
  throw new Error(`Unsupported live provider: ${providerName}`);
}

const reviewResults = [];
for (const entry of fixture.cases) {
  const response = await provider.review({
    repositoryName: "forgeiq-live-redacted-fixture",
    specialist: entry.specialist,
    changedFiles: [{
      path: "redacted/sample.ts",
      changedRanges: [{ start: 1, end: corpusMode === "golden" ? entry.source.split(/\r?\n/).length : 1 }],
      source: redactSecretsFromSource(entry.source),
      relatedTests: [],
      importedBy: [],
      relatedContext: []
    }],
    instructions: "Review the provided synthetic fixture only. Return JSON findings, not explanations."
  });
  const envelope = response.findings;
  const findings = envelope && typeof envelope === "object" && Array.isArray(envelope.findings)
    ? envelope.findings
    : [];
  reviewResults.push({ specialist: entry.specialist, caseId: entry.id, findings });
}

const result = calculateQualityMetrics(fixture.cases, reviewResults);
process.stdout.write(`${formatQualityReport(result)}\n`);
const apiMode = providerName === "openai-compatible"
  ? "chat_completions"
  : providerName === "openai-responses"
    ? "responses"
    : providerName;
process.stdout.write(`provider=${providerName} gateway=${gateway} account=${account} model=${model} api_mode=${apiMode} structured_output=${providerName === "anthropic" || providerName === "gemini" ? "provider-native-json" : structuredOutput} corpus=${corpusMode}${corpusMode === "golden" ? ` split=${corpusSplit}` : ""}\n`);

const gate = evaluateQualityGate(result, thresholds);
if (!gate.passed) {
  throw new Error(`Live review quality gate failed:\n${gate.failures.join("\n")}`);
}
