import { readFile } from "node:fs/promises";
import {
  OpenAICompatibleReviewProvider,
  calculateQualityMetrics,
  formatQualityReport
} from "../dist/index.js";

if (process.env.FORGEIQ_LIVE_SMOKE !== "1") {
  throw new Error("Live smoke tests are disabled. Set FORGEIQ_LIVE_SMOKE=1 to opt in.");
}

const account = process.env.FORGEIQ_LIVE_ACCOUNT;
const model = process.env.FORGEIQ_MODEL;
const keyEnv = process.env.FORGEIQ_LIVE_KEY_ENV ?? "OPENAI_API_KEY";
const apiKey = process.env[keyEnv];
const fixturePath = process.env.FORGEIQ_LIVE_FIXTURE;

if (!account) throw new Error("FORGEIQ_LIVE_ACCOUNT is required and must name the explicitly approved account.");
if (!model) throw new Error("FORGEIQ_MODEL is required.");
if (!apiKey) throw new Error(`Environment variable ${keyEnv} is not set.`);
if (!fixturePath) throw new Error("FORGEIQ_LIVE_FIXTURE must point to a redacted external JSON fixture.");

let fixture;
try {
  fixture = JSON.parse(await readFile(fixturePath, "utf8"));
} catch {
  throw new Error("FORGEIQ_LIVE_FIXTURE could not be read or parsed.");
}
if (!Array.isArray(fixture.cases) || !fixture.cases.every((entry) => typeof entry.source === "string" && typeof entry.specialist === "string")) {
  throw new Error("Fixture must contain a cases array with source and specialist fields.");
}

const provider = new OpenAICompatibleReviewProvider({
  apiKey,
  model,
  baseUrl: process.env.FORGEIQ_BASE_URL,
  timeoutMs: Number(process.env.FORGEIQ_LIVE_TIMEOUT_MS ?? "45000"),
  maxRetries: Number(process.env.FORGEIQ_LIVE_MAX_RETRIES ?? "0"),
  maxOutputTokens: Number(process.env.FORGEIQ_LIVE_MAX_OUTPUT_TOKENS ?? "2500"),
  structuredOutput: process.env.FORGEIQ_LIVE_STRUCTURED_OUTPUT === "json_object" ? "json_object" : "json_schema"
});

const reviewResults = [];
for (const entry of fixture.cases) {
  const response = await provider.review({
    repositoryName: "forgeiq-live-redacted-fixture",
    specialist: entry.specialist,
    changedFiles: [{
      path: "redacted/sample.ts",
      changedRanges: [{ start: 1, end: 1 }],
      source: entry.source,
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
  reviewResults.push({ specialist: entry.specialist, findings });
}

const result = calculateQualityMetrics(fixture.cases, reviewResults);
process.stdout.write(`${formatQualityReport(result)}\n`);
process.stdout.write(`provider=openai-compatible account=${account} model=${model} api_mode=chat_completions\n`);
