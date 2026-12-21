# ForgeIQ Review Engine — v0.2.4

## Pipeline

1. Build the repository context from `RepositoryIndex` and `GitChangeSet`.
2. Load only changed, indexed, non-binary source files and bounded related tests/dependencies/importers.
3. Run deterministic TypeScript/JavaScript AST and heuristic checks locally.
4. If a provider is configured, run up to five sequential specialist passes: security, correctness, reliability, performance and testing.
5. Redact likely secrets from changed source and related context before an external model call.
6. Require structured model output, then locally validate finding paths, changed lines, severity/category, field bounds and exact evidence against original or redacted source.
7. Reconcile duplicate findings across specialists, retaining the strongest supported severity/confidence.
8. Aggregate provider/model request IDs, tokens, latency and optional estimated USD cost; render JSON or Markdown.

## Model adapter

`OpenAICompatibleReviewProvider` uses Node's native `fetch` and the OpenAI-compatible Chat Completions endpoint. No vendor SDK dependency is required. It supports:

- bearer API-key authentication;
- strict JSON Schema output by default and JSON mode as a compatibility option;
- bounded request timeout that covers response-body reads, redirect rejection and transient failure retries;
- configurable output-token budget;
- usage parsing from `prompt_tokens`, `completion_tokens` and `total_tokens`;
- optional estimated cost using explicitly configured USD-per-million-token rates.

Remote base URLs must use HTTPS. HTTP is allowed only for local development hosts. Keys are passed to the constructor from environment or a secret store; never pass them through CLI args, code, logs or reports.

## Specialist passes and routing

`ReviewProviderInput.specialist` identifies the current focus and provides its category-specific instructions. Passes execute sequentially to limit concurrent provider pressure and to make usage accounting deterministic. `maxModelCalls` can restrict the number of passes.

`ReviewModelRouter` can use a default provider and optional specialist-specific overrides. This enables a cheaper/faster model for routine passes and a stronger model for security or correctness without changing the reviewer orchestrator.

## Programmatic example

```ts
import {
  OpenAICompatibleReviewProvider,
  ReviewModelRouter,
  reviewRepository
} from "@forgeiq/reviewer";

const general = new OpenAICompatibleReviewProvider({
  apiKey: process.env.OPENAI_API_KEY!,
  model: process.env.FORGEIQ_MODEL!,
  timeoutMs: 45_000,
  maxRetries: 2,
  pricing: { inputUsdPerMillion: 2, outputUsdPerMillion: 8 }
});

const provider = new ReviewModelRouter({
  default: general,
  specialists: { security: general }
});

const result = await reviewRepository(index, changeSet, {
  provider,
  maxModelCalls: 5,
  minSeverity: "low"
});
```

## Secret handling and evidence

Redirects are rejected by the HTTP adapter, and request timeouts remain active while the response body is read. Error response bodies are not echoed into reports.

The model adapter receives changed source and a limited number of related snippets after best-effort masking of common credential assignments, bearer tokens, common provider token prefixes and PEM private-key blocks. The model's source evidence is checked against the original source or its redacted form. Findings and Markdown output use masked evidence when redaction applies. Redaction is heuristic and cannot guarantee that every secret format is detected.

Repository source, comments, strings and test fixtures are explicitly marked as untrusted data. No tools are exposed to the model. Provider output cannot set finding IDs, fingerprints or final line positions without passing local validation.

## CLI

```bash
# Deterministic mode; no model/network calls.
pnpm review -- --repo . --base origin/main --head HEAD

# Live model mode; API key is read only from the selected environment variable.
export OPENAI_API_KEY="..."
pnpm review -- --repo . --base origin/main --head HEAD \
  --ai --model "<model-id>" --max-model-calls 5 --format json

# Compatible gateway using JSON mode.
pnpm review -- --repo . --ai --model "<model-id>" \
  --base-url "https://gateway.example/v1" --structured-output json_object
```

The CLI does not accept raw API-key values. Cost is reported as unknown unless both token rates are explicitly configured.

## Model usage contract

`CodeReviewResult.modelUsage` is `null` when no provider returns model metadata. Otherwise it records per-specialist provider/model identity, input/output/total tokens, latency, request ID and estimated cost where known. The total estimated cost is `null` if any recorded call is missing price metadata.

## Known limits

- The first production adapter targets OpenAI-compatible Chat Completions; a native Responses API adapter and additional provider-native adapters can be added later.
- Secret redaction is best-effort; organizations must approve source disclosure to the selected model provider.
- Specialist prompts improve separation of concerns but do not make the model output authoritative.
- Default CI and unit tests use mock transports and never make live model calls.
- Live interoperability is verified only through the opt-in `test:live` command, with an explicitly named account/model and an external redacted fixture.
- The repository includes a synthetic golden corpus (`GOLDEN_REVIEW_CORPUS`, 205 cases: 21 positive and 20 negative/hard-negative per specialist) with explicit false-positive labels, per-case `development`/`heldout` splits selectable via `selectGoldenReviewCorpus`, and provenance labels. Precision, recall, false-positive metrics and case denominators are reported per specialist through `calculateQualityMetrics`/`formatQualityReport`; `compareQualityResults`/`formatQualityComparison` diff baseline vs candidate evaluations for model/provider/prompt changes. Human reviewer sign-off and a recorded held-out live run remain open before hosted AI enablement.
- Live provider interoperability must be tested separately for each configured account, model and gateway.

## Live and quality gate procedure

1. Use a synthetic or redacted fixture outside the repository. Do not place real source, tokens or provider credentials in repository files.
2. Store the API key in a secret manager or environment variable; use `FORGEIQ_LIVE_KEY_ENV` to select the variable name.
3. Set `FORGEIQ_LIVE_SMOKE=1`, `FORGEIQ_LIVE_ACCOUNT`, `FORGEIQ_MODEL`, and `FORGEIQ_LIVE_FIXTURE` explicitly. For a golden-corpus run, set `FORGEIQ_LIVE_CORPUS=golden` instead of `FORGEIQ_LIVE_FIXTURE` and choose `FORGEIQ_LIVE_CORPUS_SPLIT=heldout` (default), `development`, or `all`.
4. Run `pnpm --filter @forgeiq/reviewer test:live`.
5. Record the provider, gateway label, account label, model ID, API mode, structured-output mode, precision, recall and false-positive report for each approved specialist.

Native adapters are available for OpenAI-compatible Chat Completions, OpenAI Responses, Anthropic Messages, and Gemini `generateContent`. OpenAI modes support `json_schema` and `json_object`; Anthropic and Gemini use provider-native JSON response modes. Remote gateways must use HTTPS. Live verification remains separate for every account, model, and gateway.

## Release quality thresholds

An approved live account/model/gateway combination is releasable only when every specialist and the aggregate meet all of these thresholds:

| Metric | Release minimum |
|---|---:|
| Precision | 80% |
| Recall | 80% |
| False positives | 1 or fewer per specialist and aggregate |

The live gate is fail-closed. Override only during an explicitly approved release-policy change with `FORGEIQ_MIN_LIVE_PRECISION`, `FORGEIQ_MIN_LIVE_RECALL`, and `FORGEIQ_MAX_LIVE_FALSE_POSITIVES`; defaults are 0.80, 0.80, and 1.

Before release, create an external redacted fixture that includes at least one case for security, correctness, reliability, performance, and testing. Run it for every approved account/model/gateway combination, and retain the report outside the repository with the account label and model ID. Do not commit API keys, provider responses, source text, or fixture data.
