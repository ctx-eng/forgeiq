import test from "node:test";
import assert from "node:assert/strict";
import { AnthropicReviewProvider } from "./anthropic-provider.js";
import { GeminiReviewProvider } from "./gemini-provider.js";
import { OpenAIResponsesReviewProvider } from "./openai-responses-provider.js";
import type { ReviewProviderInput } from "./types.js";

const input: ReviewProviderInput = {
  repositoryName: "forgeiq-fixture",
  specialist: "security",
  changedFiles: [],
  instructions: "Return a JSON findings array."
};

test("OpenAI Responses adapter sends structured output and returns telemetry", async () => {
  let url = "";
  let authorization = "";
  let body: Record<string, unknown> = {};
  const provider = new OpenAIResponsesReviewProvider({
    apiKey: "test-secret",
    model: "gpt-test",
    pricing: { inputUsdPerMillion: 2, outputUsdPerMillion: 8 },
    fetchImpl: async (requestUrl, init) => {
      url = String(requestUrl);
      authorization = new Headers(init?.headers).get("authorization") ?? "";
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        id: "resp_test",
        output_text: JSON.stringify({ findings: [] }),
        usage: { input_tokens: 100, output_tokens: 25, total_tokens: 125 }
      }), { status: 200, headers: { "x-request-id": "req_responses" } });
    }
  });
  const result = await provider.review(input);
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(authorization, "Bearer test-secret");
  assert.equal(body.model, "gpt-test");
  assert.equal((body.text as { format: { type: string } }).format.type, "json_schema");
  assert.deepEqual(result.usage, { inputTokens: 100, outputTokens: 25, totalTokens: 125 });
  assert.equal(result.requestId, "resp_test");
  assert.equal(result.estimatedCostUsd, 0.0004);
});

test("Anthropic adapter sends x-api-key and parses message content", async () => {
  let url = "";
  let apiKeyHeader = "";
  let body: Record<string, unknown> = {};
  const provider = new AnthropicReviewProvider({
    apiKey: "anthropic-secret",
    model: "claude-test",
    pricing: { inputUsdPerMillion: 3, outputUsdPerMillion: 15 },
    fetchImpl: async (requestUrl, init) => {
      url = String(requestUrl);
      apiKeyHeader = new Headers(init?.headers).get("x-api-key") ?? "";
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        id: "msg_test",
        content: [{ type: "text", text: JSON.stringify({ findings: [] }) }],
        usage: { input_tokens: 80, output_tokens: 20 }
      }), { status: 200, headers: { "x-request-id": "req_anthropic" } });
    }
  });
  const result = await provider.review(input);
  assert.equal(url, "https://api.anthropic.com/v1/messages");
  assert.equal(apiKeyHeader, "anthropic-secret");
  assert.equal(body.model, "claude-test");
  assert.deepEqual(result.usage, { inputTokens: 80, outputTokens: 20, totalTokens: 100 });
  assert.equal(result.requestId, "msg_test");
});

test("Gemini adapter sends x-goog-api-key and decodes candidate text", async () => {
  let url = "";
  let apiKeyHeader = "";
  let body: Record<string, unknown> = {};
  const provider = new GeminiReviewProvider({
    apiKey: "gemini-secret",
    model: "gemini-test",
    pricing: { inputUsdPerMillion: 1, outputUsdPerMillion: 4 },
    fetchImpl: async (requestUrl, init) => {
      url = String(requestUrl);
      apiKeyHeader = new Headers(init?.headers).get("x-goog-api-key") ?? "";
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ findings: [] }) }] } }],
        usageMetadata: { promptTokenCount: 60, candidatesTokenCount: 15, totalTokenCount: 75 }
      }), { status: 200, headers: { "x-request-id": "req_gemini" } });
    }
  });
  const result = await provider.review(input);
  assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
  assert.equal(apiKeyHeader, "gemini-secret");
  assert.equal((body.generationConfig as { responseMimeType: string }).responseMimeType, "application/json");
  assert.deepEqual(result.usage, { inputTokens: 60, outputTokens: 15, totalTokens: 75 });
  assert.equal(result.requestId, "req_gemini");
});

test("provider-native adapters reject insecure remote base URLs and empty credentials", () => {
  assert.throws(() => new AnthropicReviewProvider({ apiKey: "key", model: "model", baseUrl: "http://api.example.com" }), /HTTPS/);
  assert.throws(() => new GeminiReviewProvider({ apiKey: "", model: "model" }), /API key/);
  assert.throws(() => new OpenAIResponsesReviewProvider({ apiKey: "key", model: " " }), /model name/);
});
