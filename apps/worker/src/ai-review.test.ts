import assert from "node:assert/strict";
import test from "node:test";
import {
  AnthropicReviewProvider,
  GeminiReviewProvider,
  OpenAICompatibleReviewProvider,
  OpenAIResponsesReviewProvider
} from "@forgeiq/reviewer";
import { createWorkerReviewProvider, loadWorkerAiReviewConfig } from "./ai-review.js";

test("AI review is disabled by default and with explicit false values", () => {
  assert.equal(loadWorkerAiReviewConfig({}), undefined);
  assert.equal(loadWorkerAiReviewConfig({ FORGEIQ_WORKER_AI_REVIEW: "false" }), undefined);
  assert.equal(loadWorkerAiReviewConfig({ FORGEIQ_WORKER_AI_REVIEW: "0" }), undefined);
});

test("enabled AI review requires a model and validates provider settings", () => {
  assert.throws(
    () => loadWorkerAiReviewConfig({ FORGEIQ_WORKER_AI_REVIEW: "true" }),
    /FORGEIQ_WORKER_AI_MODEL is required/
  );
  assert.throws(
    () => loadWorkerAiReviewConfig({ FORGEIQ_WORKER_AI_REVIEW: "yes", FORGEIQ_WORKER_AI_MODEL: "m" }),
    /FORGEIQ_WORKER_AI_REVIEW/
  );
  assert.throws(
    () => loadWorkerAiReviewConfig({ FORGEIQ_WORKER_AI_REVIEW: "true", FORGEIQ_WORKER_AI_MODEL: "m", FORGEIQ_WORKER_AI_PROVIDER: "bogus" }),
    /FORGEIQ_WORKER_AI_PROVIDER/
  );
  assert.throws(
    () => loadWorkerAiReviewConfig({ FORGEIQ_WORKER_AI_REVIEW: "true", FORGEIQ_WORKER_AI_MODEL: "m", FORGEIQ_WORKER_AI_API_KEY_ENV: "1BAD" }),
    /FORGEIQ_WORKER_AI_API_KEY_ENV/
  );
  assert.throws(
    () => loadWorkerAiReviewConfig({ FORGEIQ_WORKER_AI_REVIEW: "true", FORGEIQ_WORKER_AI_MODEL: "m", FORGEIQ_WORKER_AI_SPECIALISTS: "security,bogus" }),
    /FORGEIQ_WORKER_AI_SPECIALISTS/
  );
});

test("enabled AI review parses provider, key env, specialists, and budget", () => {
  const config = loadWorkerAiReviewConfig({
    FORGEIQ_WORKER_AI_REVIEW: "true",
    FORGEIQ_WORKER_AI_MODEL: "test-model",
    FORGEIQ_WORKER_AI_PROVIDER: "anthropic",
    FORGEIQ_WORKER_AI_API_KEY_ENV: "CUSTOM_KEY_ENV",
    FORGEIQ_WORKER_AI_SPECIALISTS: "security, correctness",
    FORGEIQ_WORKER_AI_MAX_MODEL_CALLS: "2",
    FORGEIQ_MAX_AI_FILES: "5",
    FORGEIQ_MAX_AI_CONTEXT_FILES: "10",
    FORGEIQ_MAX_AI_INPUT_CHARS: "50000"
  });
  assert.ok(config);
  assert.equal(config.provider, "anthropic");
  assert.equal(config.model, "test-model");
  assert.equal(config.apiKeyEnv, "CUSTOM_KEY_ENV");
  assert.deepEqual(config.specialists, ["security", "correctness"]);
  assert.equal(config.maxModelCalls, 2);
  assert.deepEqual(config.budget, { maxChangedFiles: 5, maxRelatedContextFiles: 10, maxInputCharacters: 50_000 });
});

test("provider defaults apply per provider kind", () => {
  const base = { FORGEIQ_WORKER_AI_REVIEW: "true", FORGEIQ_WORKER_AI_MODEL: "m" };
  assert.equal(loadWorkerAiReviewConfig(base)?.apiKeyEnv, "OPENAI_API_KEY");
  assert.equal(loadWorkerAiReviewConfig({ ...base, FORGEIQ_WORKER_AI_PROVIDER: "anthropic" })?.apiKeyEnv, "ANTHROPIC_API_KEY");
  assert.equal(loadWorkerAiReviewConfig({ ...base, FORGEIQ_WORKER_AI_PROVIDER: "gemini" })?.apiKeyEnv, "GEMINI_API_KEY");
  assert.equal(loadWorkerAiReviewConfig(base)?.provider, "openai-compatible");
  assert.equal(loadWorkerAiReviewConfig(base)?.budget.maxChangedFiles, 20);
});

test("createWorkerReviewProvider builds the configured provider without exposing the key", () => {
  const config = loadWorkerAiReviewConfig({
    FORGEIQ_WORKER_AI_REVIEW: "1",
    FORGEIQ_WORKER_AI_MODEL: "test-model"
  })!;
  assert.ok(createWorkerReviewProvider(config, "sk-test") instanceof OpenAICompatibleReviewProvider);
  assert.ok(createWorkerReviewProvider({ ...config, provider: "openai-responses" }, "sk-test") instanceof OpenAIResponsesReviewProvider);
  assert.ok(createWorkerReviewProvider({ ...config, provider: "anthropic" }, "sk-test") instanceof AnthropicReviewProvider);
  assert.ok(createWorkerReviewProvider({ ...config, provider: "gemini" }, "sk-test") instanceof GeminiReviewProvider);
});
