# ForgeIQ — Repository Gap Register

> **Target:** `khulnasoft-bot/forgeiq`  
> **Branch reviewed:** `main`  
> **Release documented by the repository:** `v0.2.4`  
> **Review date:** 2026-12-20  
> **Assessment type:** Public-source review; no repository checkout, deployment access, credentials, or live GitHub App installation was available.

## 1. Purpose and interpretation

This register converts the repository review into actionable engineering work. It distinguishes source-confirmed implementation gaps from external acceptance blockers, conditional deployment risks, and product enhancements. It is not a claim that every runtime behavior has been independently exercised.

Before implementation, re-fetch `main`, record the exact commit SHA, compare the changed files against this register, and close or revise any issue that has already been addressed.

### Evidence labels

| Label | Meaning |
|---|---|
| **Confirmed in source** | Directly visible in the reviewed source or repository documentation. |
| **Blocked — external acceptance** | Repository code/tests exist, but a real deployment, credentialed integration, or human acceptance record is missing. |
| **Conditional risk** | The code path is visible, but actual exposure depends on deployment/network configuration. |
| **Product opportunity** | A scoped capability expansion, not a demonstrated defect in the current product contract. |
| **Needs validation** | Plausible concern requiring a focused test or deeper repository inspection before implementation. |

### Priority definitions

- **P0 — Release gate:** Must pass before claiming the hosted GitHub workflow is production-accepted.
- **P1 — High:** Security, correctness, or key product capability work that should precede wider adoption.
- **P2 — Medium:** Operational efficiency, measurable quality, cost control, or maintainability work.
- **P3 — Expansion:** Broader product capabilities that should follow hardening of the current supported workflow.

## 2. Current implementation baseline — preserve this work

The following capabilities are documented or directly visible in the reviewed `main` snapshot. They are not reimplementation tasks.

| Area | Existing foundation | Evidence |
|---|---|---|
| Toolchain | TypeScript monorepo, Node.js `>=22`, pnpm `12.27.0`, Turbo workspace commands | [root package.json](https://github.com/khulnasoft-bot/forgeiq/blob/main/package.json), [README](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md) |
| Verification | `pnpm verify` runs typecheck, test, and build | [root package.json](https://github.com/khulnasoft-bot/forgeiq/blob/main/package.json) |
| Repository intelligence | TypeScript/JavaScript scan, TypeScript Compiler API indexing, import/path/workspace resolution, incremental SHA-256 cache | [README](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md) |
| Review engine | Deterministic rules; provider interface; five specialist passes; local validation/reconciliation; provider usage telemetry | [reviewer.ts](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/reviewer.ts), [types.ts](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/types.ts), [README](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md) |
| Model providers | OpenAI-compatible, OpenAI Responses, Anthropic, and Gemini adapters; model routing; opt-in CLI use | [reviewer exports](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/index.ts), [README](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md) |
| Source handling | Best-effort source/context secret redaction; API keys read through environment/secret handling; model findings validated locally | [provider.ts](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/provider.ts), [README](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md) |
| GitHub intake | HMAC-SHA256 webhook signature verification, normalized PR events, GitHub App JWT/install-token flow | [worker.ts](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/github/src/worker.ts), [README](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md) |
| Durable queue | PostgreSQL queue, delivery deduplication, `SKIP LOCKED` claims, per-claim fencing, retries, dead-letter replay | [BUILD-STATUS-0.2.4](https://github.com/khulnasoft-bot/forgeiq/blob/main/docs/BUILD-STATUS-0.2.4.md), [queue package](https://github.com/khulnasoft-bot/forgeiq/tree/main/packages/github) |
| Worker safety | Isolated PR checkout contract, exact base/head SHA verification, stale/closed/draft handling, lease-loss cancellation, per-head serialization | [worker.ts](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/github/src/worker.ts), [worker CLI](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/worker/src/cli.ts) |
| Operations | PostgreSQL provisioning, migration, backup/PITR, lease/retry tuning, retention and replay instructions | [PRODUCTION-OPERATIONS](https://github.com/khulnasoft-bot/forgeiq/blob/main/docs/PRODUCTION-OPERATIONS.md) |
| Deployment manifests | Separate Render webhook web service, worker service, and PostgreSQL database | [render.yaml](https://github.com/khulnasoft-bot/forgeiq/blob/main/render.yaml) |

**Preservation rule:** Do not replace the queue, fencing model, GitHub worker orchestration, TypeScript AST indexer, model provider adapters, or evidence validator merely to make the architecture look different. First demonstrate a defect with a failing test or operational evidence.

## 3. Prioritized gap register

### FI-001 — Complete live GitHub App acceptance

- **Priority:** P0 — release gate
- **Category:** Production acceptance / integration
- **Evidence status:** Blocked — external acceptance
- **Scope:** Existing feature; acceptance work, not a rewrite.
- **Evidence:** The v0.2.4 report says PostgreSQL 16/17 integration suites pass, but the end-to-end path mocks GitHub token exchange, PR snapshot retrieval, and review publication. The report explicitly leaves the deployed GitHub App flow blocked. The live acceptance checklist also records webhook enqueue, worker process, exact-head publication, duplicate delivery, stale/draft handling, and human review as blocked.
- **Source links:** [BUILD-STATUS-0.2.4.md](https://github.com/khulnasoft-bot/forgeiq/blob/main/docs/BUILD-STATUS-0.2.4.md#L171-L203), [LIVE-GITHUB-APP-ACCEPTANCE.md](https://github.com/khulnasoft-bot/forgeiq/blob/main/docs/LIVE-GITHUB-APP-ACCEPTANCE.md#L171-L210)
- **Impact:** CI success alone cannot prove that the deployed receiver, real GitHub App credentials, worker deployment, and review publication operate correctly together.
- **Required work:** Execute the existing `pnpm test:live:github` acceptance runner against an approved disposable repository; deliver a real signed webhook; redeliver the same delivery ID; observe PostgreSQL enqueue/claim; verify exact PR head SHA and added-line placement; confirm duplicate review suppression; test stale, closed, and draft PR outcomes; obtain a human reviewer record.
- **Acceptance criteria:** Every row in the live acceptance checklist has sanitized, reproducible evidence and a named human reviewer. No secrets, private keys, installation tokens, or raw webhook bodies are committed.
- **Dependencies:** A safe staging deployment, PostgreSQL service, approved GitHub App installation, disposable repository, and human reviewer. Complete FI-003 and FI-004 before exposing the hardened staging service publicly.
- **Owner type:** Release operator / platform engineer; AI coding agent can prepare scripts and evidence templates but cannot supply credentials or human approval.

### FI-002 — Hosted GitHub worker currently runs deterministic-only review

- **Priority:** P1 — high product capability gap, conditional on hosted AI being part of the product promise
- **Category:** AI integration / worker configuration
- **Evidence status:** Confirmed in source
- **Evidence:** `apps/worker/src/cli.ts` imports `reviewRepository` and its analyzer callback calls `reviewRepository(index, changes)` without a `provider` option. The worker configuration contract currently contains database, GitHub, lease, retry, file/comment, checkout, and pool settings, but no AI provider/model configuration. In `packages/reviewer/src/reviewer.ts`, a call without `options.provider` adds the explicit deterministic-only warning.
- **Source links:** [worker CLI](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/worker/src/cli.ts#L93-L108), [worker config](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/worker/src/config.ts#L0-L17), [reviewer behavior](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/reviewer.ts#L73-L90)
- **Important distinction:** AI review exists in the reviewer package and CLI and is explicitly opt-in. This finding is about the hosted GitHub worker path, not missing provider adapters or missing AI support across ForgeIQ.
- **Impact:** A GitHub App installation can publish deterministic findings while users may reasonably expect the hosted automation to use the product's available specialist AI review.
- **Required work:** Decide and document whether hosted PR AI review is in scope. If yes, add an opt-in worker review policy; configure provider/model/specialists and safe secret loading; pass a constructed provider to `reviewRepository`; preserve deterministic fallback and validation; record model telemetry; never place credentials in queue payloads or logs.
- **Acceptance criteria:** With no AI flag/configuration, the current deterministic-only output and behavior remain unchanged. With explicitly approved AI configuration, the worker runs only the configured specialists, applies the same evidence validation/reconciliation as the CLI, records safe telemetry, and preserves deterministic findings if the provider fails.
- **Dependencies:** FI-005 (aggregate input and call budget), FI-006 (evaluation corpus and release gate), and an approved source-code disclosure policy. These are required before enabling hosted AI by default; opt-in implementation can be developed behind a disabled feature flag.
- **Owner type:** Reviewer/worker maintainer + security/privacy reviewer.

### FI-003 — Harden webhook and worker container runtime images

- **Priority:** P1
- **Category:** Container security / supply chain
- **Evidence status:** Confirmed in source
- **Evidence:** Both runtime stages use `node:22-slim` and do not declare a non-root `USER`. They copy the build-stage root `node_modules`, all `apps`, and all `packages` into the final image. The worker image additionally installs Git at runtime. This does not prove an exploitable vulnerability, but it is an avoidable privilege and image-content hardening gap for a service handling untrusted repository input.
- **Source links:** [worker Dockerfile](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/worker/Dockerfile), [webhook Dockerfile](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/webhook/Dockerfile)
- **Impact:** Root execution increases the impact of a process compromise. Shipping build/development dependencies and unused workspace files increases image size and attack surface.
- **Required work:** Build minimal runtime dependency closures for each app; copy compiled outputs and required runtime assets only; install production dependencies only in the runtime artifact; run as an unprivileged user; make worker checkout/temp paths writable only by the runtime user; keep Git only in the worker image; pin base image by digest where release policy allows; generate an SBOM and scan the final image.
- **Acceptance criteria:** Both containers start and pass their integration/smoke tests as non-root; webhook does not contain Git unless a demonstrated runtime need exists; worker can still create/delete isolated checkouts; final images contain only the runtime dependency closure and required migrations/assets; image scan and SBOM are attached to CI artifacts.
- **Dependencies:** Baseline `pnpm verify`; inspect package manifests and runtime file needs before optimizing the workspace copy strategy.
- **Owner type:** Build/release engineer.

### FI-004 — Restrict access to the operational metrics endpoint

- **Priority:** P1 before public production deployment; otherwise P2
- **Category:** Deployment security / observability
- **Evidence status:** Conditional risk; route is confirmed, external reachability depends on ingress policy
- **Evidence:** `apps/webhook/src/server.ts` serves `GET /metrics` without route-level authentication. It reports queue depth, expired leases, oldest queued age, active worker count, webhook event counts, review outcomes, and worker heartbeat identifiers. The Render manifest declares the receiver as a `type: web` service. The inspected repository does not show a network allowlist or route authentication for `/metrics`.
- **Source links:** [metrics route](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/webhook/src/server.ts#L195-L212), [metrics content](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/webhook/src/server.ts#L59-L108), [Render service](https://github.com/khulnasoft-bot/forgeiq/blob/main/render.yaml#L319-L372)
- **Impact:** If the route is reachable through the public ingress, an unauthenticated client can learn operational metadata useful for service profiling or targeted disruption. Metrics do not appear to expose raw PR source or credentials in the inspected renderer.
- **Required work:** Prefer private/internal scrape networking or ingress allowlisting. If the platform cannot enforce this reliably, add an authentication mechanism that Prometheus can use. Keep health/readiness endpoints separate. Add tests for unauthorized, authorized, and scrape-client behavior.
- **Acceptance criteria:** `/metrics` is not reachable from unauthorized public networks in the deployed environment; authorized monitoring still receives valid Prometheus text; no secrets, raw event bodies, repository source, or installation tokens are present.
- **Dependencies:** Deployment/infrastructure decision; can be implemented alongside FI-003.
- **Owner type:** Platform/security engineer.

### FI-005 — Add a repository-wide AI input and review budget

- **Priority:** P2
- **Category:** Cost control / latency / reliability
- **Evidence status:** Confirmed capability gap in the reviewed request construction path
- **Evidence:** CLI settings bound specialist calls and output tokens, but the provider input builder caps changed source per file (`30,000` characters) and related context per file (`8,000` characters) rather than enforcing a whole-review input budget. A large set of changed files and related contexts can therefore still produce a large aggregate request. The reviewer sequentially limits specialist calls, but no aggregate request-token or source-byte budget is exposed in the reviewed public options.
- **Source links:** [provider input builder](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/provider.ts#L14-L44), [review call loop](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/reviewer.ts#L79-L118), [CLI model limits](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md#L121-L135)
- **Impact:** Large pull requests can increase model latency/cost or exceed provider context limits even when each individual file is truncated.
- **Required work:** Add global changed-file, source-byte, related-context-file, input-token-estimate, specialist-call, output-token, timeout, and optional configured-cost limits. Use an injected/model-aware tokenizer where available; otherwise use an explicitly documented conservative byte/character safety cap and do not claim exact token counts. Select context by changed-hunk relevance rather than arbitrary order. Emit structured truncation/budget warnings and telemetry.
- **Acceptance criteria:** An oversized synthetic PR produces a bounded request under all configured limits, stable file/context selection, and a structured warning. Existing small-review outputs remain unchanged. If pricing is absent, cost remains unknown rather than fabricated.
- **Dependencies:** None for CLI/library; FI-002 must depend on these controls before hosted AI is enabled.
- **Owner type:** Reviewer maintainer.

### FI-006 — Expand the human-reviewed AI evaluation corpus

- **Priority:** P2; required before turning on hosted AI broadly
- **Category:** AI quality / regression testing
- **Evidence status:** Confirmed evaluation-depth limitation, not proof of poor model quality
- **Evidence:** `GOLDEN_REVIEW_CORPUS` currently contains ten synthetic cases: one expected-positive and one expected-negative/false-positive case for each of five specialists. The README also supports a separate external live fixture and applies minimum precision/recall thresholds; the small checked-in corpus is therefore a baseline, not the only possible release evidence.
- **Source links:** [golden corpus](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/golden-corpus.ts), [quality metrics](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/quality.ts), [live quality gate docs](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md#L136-L161)
- **Impact:** Two cases per specialist are not enough to characterize realistic recall, false-positive behavior, language variation, cross-file context, or regressions across provider/model/prompt changes.
- **Required work:** Grow the corpus with human-reviewed, synthetic or sanitized examples. Cover realistic positive findings, hard negatives, ambiguous cases, multi-file behavior, edge cases, and each currently supported language. Keep a held-out subset separate from prompt/provider development cases. Report per-specialist precision, recall, false positives, false negatives, and sample counts. Preserve the existing threshold semantics until evidence supports a deliberate change.
- **Suggested initial target:** At least 20 positive and 20 negative/hard-negative examples per specialist, then expand from real, sanitized outcomes. This is a planning target, not a claim that the current product already needs 200 cases to pass CI.
- **Acceptance criteria:** Every specialist has a documented corpus size, reviewer provenance, expected findings, hard-negative labels, and reproducible evaluation output. A prompt/provider change cannot be promoted without the held-out evaluation report.
- **Dependencies:** None for corpus construction; FI-002 hosted AI enablement must wait for this gate to be accepted.
- **Owner type:** AI quality owner / human code reviewers.

### FI-007 — Automate safe PostgreSQL queue retention

- **Priority:** P2
- **Category:** Operations / data lifecycle
- **Evidence status:** Operational automation opportunity
- **Evidence:** Production operations documents a 30-day initial retention window and supplies manual SQL deletion statements for completed and dead-letter jobs plus orphaned webhook delivery records. The document warns that deleting inbox rows before the deduplication window may allow an old GitHub retry to enqueue again.
- **Source link:** [PRODUCTION-OPERATIONS.md — retention](https://github.com/khulnasoft-bot/forgeiq/blob/main/docs/PRODUCTION-OPERATIONS.md#L248-L266)
- **Impact:** Manual cleanup can be skipped, performed inconsistently, or executed in the wrong order. Unbounded retention grows database storage; unsafe cleanup can weaken webhook idempotency.
- **Required work:** Add an operator-triggered retention command or scheduled job with dry-run, bounded batches, explicit age cutoffs, archival/export hook, transaction safety, audit identity/change reference, and metrics. Retain delivery deduplication rows for at least the configured deduplication window and only purge them after dependent jobs are removed and the policy permits it.
- **Acceptance criteria:** Tests prove that active/queued/leased jobs are not removed; dependent records are deleted in safe order; the deduplication window is preserved; interrupted batches can be rerun safely; dry-run reports counts without mutation.
- **Dependencies:** Confirm production retention policy, archive requirements, and where scheduled operations will run.
- **Owner type:** Database/platform engineer.

### FI-008 — Introduce a tested language-adapter contract

- **Priority:** P3 — product expansion
- **Category:** Repository intelligence / language support
- **Evidence status:** Confirmed current scope; enhancement rather than defect
- **Evidence:** The README defines scanning and AST indexing for TypeScript/JavaScript and identifies the TypeScript Compiler API as the parser/indexing foundation. No claim is made here that other languages are promised by the current release.
- **Source link:** [README — repository and monorepo analysis](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md#L215-L228)
- **Impact:** Polyglot repositories receive incomplete symbol/dependency context; users may misinterpret unscanned source as fully analyzed unless the report communicates language coverage clearly.
- **Required work:** First make detected/supported/unsupported file coverage explicit in scan reports. Then define a language adapter contract for file discovery, parsing, symbols, imports, resolution, package ownership, and source locations. Implement one language at a time, beginning with Python, followed by Rust and Go only after the contract is stable.
- **Acceptance criteria:** Unsupported-language files are counted and visibly reported, never silently represented as analyzed. Each adapter has fixtures for parse errors, import resolution, packages/workspaces, changed-line mapping, and cross-file graph edges. Existing TypeScript/JavaScript results remain regression-tested.
- **Dependencies:** Language-neutral repository-intel contract design; do not modify current TS/JS implementation before adapter tests are in place.
- **Owner type:** Repository-intelligence maintainer.

### FI-009 — Add repository architecture policies and historical finding state

- **Priority:** P3 — product expansion
- **Category:** Engineering assurance / analysis product
- **Evidence status:** Product opportunity; not a demonstrated bug
- **Evidence:** The current README documents repository graph/indexing, deterministic findings, AI findings, coverage summaries, and PR review automation. It does not describe a policy engine that stores organization-specific architecture rules or durable finding history across PRs/releases.
- **Source link:** [README — package and capability overview](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md#L196-L210)
- **Impact:** Teams cannot yet treat ForgeIQ as a long-lived architecture/quality governance layer based solely on the documented current capabilities.
- **Required work:** Introduce a versioned policy schema for allowed/forbidden package dependencies, dependency cycles, boundary direction, and public API contracts. Design a finding fingerprint and persistence contract that tracks open, fixed, regressed, suppressed, and accepted-risk states across commits. Add expiry and actor/reason fields to suppressions.
- **Acceptance criteria:** Policy evaluation is deterministic and explainable; policy violations reference concrete graph edges/files; finding history correctly distinguishes fixed from absent due to scan coverage; suppression requires an actor/reason and can expire.
- **Dependencies:** FI-008 language adapter contract if policies must be polyglot; otherwise a first version can target existing TypeScript/JavaScript graphs.
- **Owner type:** Product architect / repository-intelligence maintainer.

## 4. Explicitly not filed as gaps

The following items were deliberately excluded to avoid duplicating completed work or claiming unsupported defects:

1. Replacing PostgreSQL with Redis or another queue: no evidence justifies this; current queue work is a strength.
2. Rebuilding GitHub signature verification, JWT exchange, installation-token handling, stale-head validation, or per-head serialization: these paths are present.
3. Rewriting the TypeScript AST indexer or replacing the reviewer/provider contracts: the existing foundations should be preserved.
4. Claiming the entire GitHub integration is absent: the receiver, worker, Render service definitions, live runner, and acceptance checklist exist. The real deployed acceptance is still blocked.
5. Claiming AI is absent from ForgeIQ: AI provider adapters, CLI integration, quality gates, and programmatic APIs exist. The specific uncovered gap is the hosted worker's missing provider wiring.
6. Treating a broader corpus, language adapters, architecture policy, or dashboard as P0 production defects. These are improvements with explicit sequencing.

## 5. Review references

- [Repository README](https://github.com/khulnasoft-bot/forgeiq/blob/main/README.md)
- [v0.2.4 build status](https://github.com/khulnasoft-bot/forgeiq/blob/main/docs/BUILD-STATUS-0.2.4.md)
- [Live GitHub App acceptance checklist](https://github.com/khulnasoft-bot/forgeiq/blob/main/docs/LIVE-GITHUB-APP-ACCEPTANCE.md)
- [Production PostgreSQL and queue operations](https://github.com/khulnasoft-bot/forgeiq/blob/main/docs/PRODUCTION-OPERATIONS.md)
- [Hosted worker entry point](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/worker/src/cli.ts)
- [Webhook metrics route](https://github.com/khulnasoft-bot/forgeiq/blob/main/apps/webhook/src/server.ts)
- [Reviewer input builder](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/provider.ts)
- [Golden review corpus](https://github.com/khulnasoft-bot/forgeiq/blob/main/packages/reviewer/src/golden-corpus.ts)
