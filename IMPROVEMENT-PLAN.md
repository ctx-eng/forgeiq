# ForgeIQ — Dependency-Aware Improvement Plan

> **Target:** `khulnasoft-bot/forgeiq`  
> **Reviewed branch:** `main` · **Documented release:** `v0.2.4`  
> **Plan date:** 2026-12-20  
> **Companion register:** [`GAP-REGISTER.md`](./GAP-REGISTER.md)

## 1. Mission

Improve ForgeIQ into a dependable repository-intelligence and engineering-assurance platform while preserving its existing strengths: TypeScript/JavaScript repository indexing, deterministic checks, evidence-validated optional AI review, GitHub App integration, and PostgreSQL-backed durable processing.

The plan is intentionally incremental. Production safety and proof come before broader language coverage or additional AI autonomy.

## 2. Execution rules for the coding agent

1. **Refresh first.** Fetch the latest `main`, record the exact commit SHA, inspect current status, and compare every proposed issue against current code. Close work already completed upstream.
2. **Establish a baseline.** Run the repository's documented `pnpm verify` using its pinned Node/pnpm versions. Save command output and environment/version information. Do not fix unrelated failures under a gap issue.
3. **Read before editing.** Inspect the relevant package contracts, tests, docs, manifests, and callers before changing code.
4. **Preserve completed architecture.** Do not rewrite queue semantics, fencing tokens, worker leasing, exact-SHA checks, AST indexing, provider adapters, or evidence validation without a reproducible defect.
5. **Issue-sized changes.** One issue should produce one reviewable PR-sized change, regression tests, and documentation updates. Keep unrelated refactors out.
6. **Fail closed at trust boundaries.** No PR source execution, no model credentials in queue payloads/logs, no review publication after lease loss or stale SHA, and no unvalidated model finding publication.
7. **Feature flags default off.** Hosted AI stays disabled unless explicitly enabled and approved by policy.
8. **Evidence-based status.** Use `Designed`, `Implemented`, `CI-verified`, `Deployment-verified`, and `Human-accepted` as distinct statuses. A passing mock test is not live GitHub acceptance.
9. **No fabricated completion.** If credentials, a staging service, or a human reviewer are unavailable, record the external blocker and leave the gate blocked.
10. **Re-run targeted and workspace verification.** Every code issue must run focused tests plus `pnpm verify` where feasible.

## 3. Dependency overview

```mermaid
flowchart TD
    BASE[FIQ-000: Refresh branch and capture baseline]
    CONT[FIQ-010: Harden runtime containers]
    MET[FIQ-020: Restrict metrics access]
    LIVE[FIQ-030: Live GitHub App acceptance]
    BUD[FIQ-040: Global AI input and call budgets]
    CORP[FIQ-050: Expand AI quality corpus]
    WAI[FIQ-060: Optional hosted-worker AI]
    RET[FIQ-070: Safe automated queue retention]
    LANG[FIQ-080: Language adapter contract]
    ARCH[FIQ-090: Architecture policies and finding history]

    BASE --> CONT
    BASE --> MET
    CONT --> LIVE
    MET --> LIVE
    BASE --> BUD
    BASE --> CORP
    BUD --> WAI
    CORP --> WAI
    BASE --> RET
    BASE --> LANG
    LANG --> ARCH
```

**Parallelizable after baseline:** container hardening, metrics access control, AI budget design, corpus expansion, and retention design can proceed independently when separate PRs touch separate modules. Live acceptance should use hardened staging. Hosted-worker AI must wait for both input budgets and the expanded quality gate. Architecture governance should wait for a stable language adapter contract if multi-language rules are in scope.

## 4. Work packages and implementation issues

### FIQ-000 — Refresh main and capture a reproducible baseline

- **Related gaps:** All
- **Priority:** P0 process prerequisite
- **Dependencies:** None
- **Status at plan creation:** Not run in the user's checkout

**Tasks**

1. Fetch `origin/main`; record `git rev-parse origin/main` and working-tree state.
2. Check for any changes already landed since this public-source assessment.
3. Confirm Node.js `>=22` and pnpm `12.27.0` as currently pinned.
4. Run `pnpm install --frozen-lockfile` and `pnpm verify`.
5. Record PostgreSQL integration suite status and CI report link. Do not claim the live GitHub test passed unless actually run with approved credentials.
6. Create a delta report mapping each `FI-00x` gap to `still-open`, `already-fixed`, `not-reproducible`, or `blocked-external`.

**Deliverables**

- `docs/assessment/BASELINE-2026-12-20.md` (or dated current equivalent)
- Exact commit SHA and verification log/artifact references
- Updated open-issue set

**Acceptance criteria**

- Baseline can be reproduced by another engineer.
- Every issue in this plan is reconciled against the exact reviewed SHA.
- No implementation begins against stale assumptions.

---

### FIQ-010 — Harden production container images

- **Related gap:** FI-003
- **Priority:** P1
- **Dependencies:** FIQ-000
- **Suggested scope:** `apps/webhook/Dockerfile`, `apps/worker/Dockerfile`, package deployment configuration, CI image checks

**Tasks**

1. Trace each app's runtime imports and assets, including the three GitHub SQL migrations and any required workspace package metadata.
2. Produce a minimal runtime dependency tree per service. Use the pnpm-supported workspace deployment/pruning mechanism appropriate to the current lockfile and workspace configuration; do not assume a command works without testing it.
3. Use multi-stage builds so the final image does not contain TypeScript build tooling, test dependencies, or unrelated package source unless required at runtime.
4. Configure an unprivileged runtime user. Ensure application directories, cache directories, migration assets, and worker checkout/temp directories have the minimum required ownership/permissions.
5. Keep Git in the worker image only if the isolated checkout path requires it; omit it from the webhook image.
6. Pin the runtime base image according to the repository's patching policy. Prefer digest pinning for release artifacts and automate digest updates.
7. Add final-image vulnerability scanning and SBOM generation to CI/release workflows.
8. Add container tests that assert the effective UID is non-zero and the worker can still perform an isolated checkout and clean up.

**Tests and verification**

- Build both images from a clean checkout.
- Start webhook image against disposable PostgreSQL and verify `/healthz`, `/readyz`, and webhook rejection for an invalid signature.
- Start worker image with test doubles or a disposable queue and verify startup, claim loop, and graceful shutdown.
- Confirm the worker can create and remove its checkout path as the non-root user.
- Compare image contents to the runtime dependency manifest; attach SBOM and scan output.

**Acceptance criteria**

- Both services run as non-root.
- Webhook image contains no unnecessary Git executable.
- Worker still performs isolated checkout and gracefully shuts down.
- Final images contain only required runtime artifacts/dependencies.
- Build, package, and integration checks pass.

**Do not do**

- Do not replace Node or change package managers as part of this issue.
- Do not remove migration files, package metadata, or runtime modules until clean-container tests prove they are unused.

---

### FIQ-020 — Restrict public access to operational metrics

- **Related gap:** FI-004
- **Priority:** P1 for public deployment / P2 otherwise
- **Dependencies:** FIQ-000
- **Suggested scope:** `apps/webhook/src/server.ts`, Render/network config, deployment docs, server tests

**Tasks**

1. Decide whether metrics are served only on a private/internal monitoring network or protected by authentication at the application/ingress layer.
2. Prefer platform-level private networking/IP allowlisting where available. If that is not reliable for the target deployment, implement scrape-compatible authentication.
3. Keep `/healthz` and `/readyz` behavior independent from metrics protection so orchestrator health checks do not require monitoring credentials.
4. Avoid putting credentials in URLs or query parameters.
5. Review metric labels for high cardinality and sensitive operational identifiers. If worker IDs are not needed by the monitoring system, aggregate them rather than exposing them as labels.
6. Update deployment examples and production operations docs.

**Tests and verification**

- Unit tests for unauthorized and authorized metrics requests.
- Integration test using the actual auth/network policy selected for deployment.
- Verify Prometheus can still scrape expected counters/gauges.
- Verify no raw payload, source text, credential, or installation token appears in metrics.

**Acceptance criteria**

- Unapproved public clients cannot read queue/worker metrics.
- Authorized monitoring remains operational.
- Health and readiness probes continue to work.

---

### FIQ-030 — Complete real GitHub App deployment acceptance

- **Related gap:** FI-001
- **Priority:** P0 release gate
- **Dependencies:** FIQ-010, FIQ-020, FIQ-000; also requires external GitHub App credentials, staging, and human reviewer
- **Suggested scope:** Existing runner and `docs/LIVE-GITHUB-APP-ACCEPTANCE.md`; change production code only if the real run reveals a defect

**Tasks**

1. Provision an approved disposable GitHub repository and install the App with the minimum documented permissions.
2. Deploy the webhook receiver and separate worker to staging; provision PostgreSQL and apply migrations.
3. Configure GitHub App ID/private key and webhook secret through the approved secret manager. Do not store values in repository files or evidence logs.
4. Create a non-draft synthetic PR containing a known added-line finding.
5. Run the existing live test runner with the required opt-in environment flag and webhook URL.
6. Re-deliver the same GitHub delivery ID and verify deduplication.
7. Observe durable enqueue, worker claim, lease heartbeat, review processing, and queue acknowledgement.
8. Verify exact PR head SHA, added-line inline comment placement, and no duplicate review on rerun.
9. Exercise stale-head, closed, and draft outcomes.
10. Obtain human reviewer approval/dismissal and record a sanitized evidence summary.
11. Update the acceptance checklist only for checks that actually passed.

**Tests and verification**

- Keep unit/real-PostgreSQL CI tests unchanged and passing.
- Capture sanitized GitHub run identifiers, delivery IDs if policy permits, PR URL, head SHA, queue state transitions, and reviewer identity in a protected evidence record.
- Confirm the review does not execute untrusted PR scripts or tests.

**Acceptance criteria**

- Every row in `LIVE-GITHUB-APP-ACCEPTANCE.md` is completed with genuine evidence.
- No fake/mocked provider response is accepted as live publication proof.
- No secrets or raw webhook payloads are retained in the repository.
- Human acceptance is recorded.

**External blocker rule**

If approved credentials or a human reviewer are unavailable, leave FIQ-030 `blocked-external`; do not replace it with a mock test or mark it complete.

---

### FIQ-040 — Add aggregate AI request budgets

- **Related gap:** FI-005
- **Priority:** P2
- **Dependencies:** FIQ-000
- **Suggested scope:** `packages/reviewer/src/provider.ts`, `packages/reviewer/src/reviewer.ts`, reviewer option types, CLI parsing, tests, README

**Tasks**

1. Define a typed `ReviewBudget` (names may be adjusted to match existing naming) covering at minimum: maximum changed files sent to a model, total source/context bytes or characters, related-context file count, specialist/model-call count, output tokens, and request timeout.
2. Add an aggregate input limit across the complete review, not just independent per-file truncation.
3. If exact token counting is needed, inject a provider/model-specific estimator. Otherwise enforce a documented conservative byte/character ceiling and label the token count as estimated/unknown.
4. Select files and related context deterministically using changed-range overlap, dependency/test relationship, and stable path tie-breakers.
5. Ensure redaction is applied before serialization and budget accounting does not accidentally expose raw content in diagnostic errors.
6. Emit structured warning codes for file/context/token/output-budget truncation.
7. Preserve existing `maxModelCalls` and `maxOutputTokens` options for backward compatibility; map them into the new budget object where possible.
8. Keep monetary budget enforcement honest: require explicit configured prices or report monetary cost as unknown. Never hard-code live model prices.

**Tests and verification**

- Huge changed-file count.
- One exceptionally large source file.
- Many related files.
- Deterministic selection across repeated runs.
- Secret-like values in discarded and retained contexts.
- Provider with and without a token estimator.
- Existing small review golden fixtures.

**Acceptance criteria**

- No provider request exceeds the configured aggregate budget.
- The same input produces the same selected context.
- Truncation is visible in machine-readable and Markdown outputs.
- Existing CLI flags and default deterministic behavior remain compatible.

---

### FIQ-050 — Expand AI review evaluation data and release reporting

- **Related gap:** FI-006
- **Priority:** P2
- **Dependencies:** FIQ-000; can run in parallel with FIQ-040
- **Suggested scope:** `packages/reviewer/src/golden-corpus.ts`, quality metrics/reporting, external live fixture process, reviewer docs

**Tasks**

1. Audit current ten cases and retain them as baseline regression cases unless a label is demonstrably incorrect.
2. Add human-reviewed examples for each of the five specialists, including realistic positives, hard negatives, ambiguous but non-actionable examples, and cross-file cases.
3. Initial target: at least 20 expected-positive and 20 negative/hard-negative cases per specialist. Treat this as a starting floor; increase based on observed review diversity.
4. Add cases for currently supported TypeScript/JavaScript variations, test patterns, package boundaries, and changed-line evidence constraints.
5. Separate development/tuning cases from held-out evaluation cases. Document provenance and reviewer sign-off; sanitize source.
6. Report case counts alongside precision, recall, false positives, false negatives, and aggregate metrics. A metric without a meaningful denominator must be `null`/not evaluable, not coerced to 0% or 100%.
7. Add regression comparison output for model/provider/prompt version changes.
8. Keep checked-in synthetic cases distinct from any private external fixture; never commit customer source.

**Tests and verification**

- Unit tests for label matching and per-case aggregation.
- Duplicate/unknown case ID handling.
- Missing specialist coverage.
- Empty denominator behavior.
- Human-reviewed evaluation run with a recorded provider/model/prompt version.

**Acceptance criteria**

- Every specialist meets the initial corpus target or has an explicit documented exception.
- Held-out evaluation is reproducible and not used to tune the same prompt/model revision.
- Reports show denominators and per-specialist results.
- AI feature rollout cannot rely solely on the original two cases per specialist.

---

### FIQ-060 — Add opt-in AI specialist review to the hosted worker

- **Related gap:** FI-002
- **Priority:** P1 capability; release enablement depends on AI gates
- **Dependencies:** FIQ-040 and FIQ-050; security/privacy approval for source disclosure; FIQ-030 is required before public production activation
- **Suggested scope:** `apps/worker/src/cli.ts`, `apps/worker/src/config.ts`, `packages/reviewer`, secret manager integration, Render environment documentation, worker tests

**Tasks**

1. Write an ADR that decides whether the GitHub App worker should support model-backed specialist review and defines whether the feature is opt-in per deployment, organization, or repository.
2. Add worker configuration for disabled-by-default AI mode, provider/API mode, model, specialist allowlist, maximum model calls, token/input budgets, timeouts, retry behavior, and optional explicit token prices.
3. Load provider credentials using the existing secret-management pattern. Prefer a provider secret interface; never serialize secret values into queue jobs, telemetry, review reports, or thrown error text.
4. Build the provider using the existing adapter and `ReviewModelRouter` contracts. Do not create a second provider abstraction.
5. Pass the provider and bounded review options into `reviewRepository` inside the worker analyzer callback.
6. Keep deterministic rules first and keep deterministic findings when AI fails. Ensure an AI provider timeout/cancellation respects the worker's `AbortSignal` and lease-loss behavior.
7. Preserve current exact head/base SHA checks, evidence validation, inline comment mapping, and review publication rules.
8. Make source-code disclosure explicit in deployment docs and configuration. A worker should not send source to a provider merely because credentials happen to exist.
9. Add telemetry for provider, model, specialist, input/output tokens, latency, request ID, and estimated cost only when pricing is configured. Do not log source or raw provider responses.
10. Keep check-run publication policy independent; model findings remain advisory unless a separate, explicit policy is introduced.

**Tests and verification**

- Default worker config does not call a provider.
- Explicit opt-in constructs the correct provider and routes only allowed specialists.
- Missing/invalid secret fails safely and does not leak values.
- Provider timeout/error leaves deterministic findings intact.
- Lease loss aborts model processing and prevents publication.
- Model output is validated and rejected if it references nonexistent files/lines/evidence.
- AI budget limits from FIQ-040 are enforced in worker execution.
- All existing PostgreSQL queue and worker tests pass without behavior changes.

**Acceptance criteria**

- AI remains disabled unless explicitly approved.
- AI-enabled worker uses the existing reviewer and validation path.
- Provider failures do not discard deterministic output or publish unsupported findings.
- No credentials or source content enter durable queue payloads or ordinary logs.
- FIQ-050 held-out quality gate passes before enabling AI in production.

---

### FIQ-070 — Implement safe, auditable queue retention

- **Related gap:** FI-007
- **Priority:** P2
- **Dependencies:** FIQ-000; confirmed data-retention policy and scheduler/operations owner
- **Suggested scope:** `packages/github` queue operations, migration only if needed, CLI/operator command or scheduled task, production operations docs

**Tasks**

1. Convert the existing documented 30-day manual SQL procedure into an explicit retention policy/configuration. Preserve the deduplication requirement from the current operations document.
2. Add a dry-run mode that reports candidate counts and age ranges without mutating rows.
3. Delete completed and dead-letter job rows in bounded batches, preserving active/queued/leased jobs.
4. Purge webhook delivery/inbox rows only after dependent jobs are absent and the deduplication window has elapsed.
5. Provide an archival/export hook before destructive deletion where policy requires it.
6. Record operator identity, execution time, retention policy version, row counts, and change/incident reference without recording raw event bodies or secrets.
7. Make interrupted runs idempotent and observable.
8. Document scheduling, alerting, failure recovery, and manual break-glass procedure.

**Tests and verification**

- Dry run performs no writes.
- Queued, leased, and recent completed rows remain.
- Expired completed/dead-letter records are selected correctly.
- Webhook delivery deduplication is retained for its full configured period.
- Orphan deletion order is enforced.
- Restarting after a partial batch is safe.

**Acceptance criteria**

- A scheduled/operator-run cleanup cannot delete active work or shorten deduplication protection.
- Every run is auditable and emits row-count metrics.
- Backup/archive policy is followed before permanent deletion.

---

### FIQ-080 — Define and test language adapters

- **Related gap:** FI-008
- **Priority:** P3
- **Dependencies:** FIQ-000; language-neutral contract design
- **Suggested scope:** `packages/repository-intel`, scanner/indexer types, report format, fixtures

**Tasks**

1. Add report fields for supported, unsupported, skipped, and parse-failed file counts. Prevent silent interpretation of unscanned files as fully analyzed.
2. Define a language adapter contract for file selection, syntax parsing, symbol extraction, imports, resolution, package ownership, and location mapping.
3. Keep the existing TypeScript Compiler API implementation behind the adapter without changing its behavior.
4. Add Python as the first new adapter only after interface tests exist.
5. Add Rust and Go as later, separately accepted adapters.
6. Ensure language-specific parse failures are warnings with paths/locations and do not fail unrelated language scans.

**Tests and verification**

- Adapter contract conformance suite.
- Fixture repositories for each language.
- Workspace/package/dependency resolution tests.
- Changed-line mapping tests.
- Unsupported-file reporting tests.

**Acceptance criteria**

- TypeScript/JavaScript output remains regression-compatible.
- Each additional language is supported only after parser, resolver, location, and fixture tests pass.
- Reports clearly describe the boundary of analysis coverage.

---

### FIQ-090 — Add architecture policy evaluation and persistent finding lifecycle

- **Related gap:** FI-009
- **Priority:** P3
- **Dependencies:** FIQ-000; FIQ-080 if policies must support multiple languages
- **Suggested scope:** repository graph contracts, policy schema, findings store, reports/CLI

**Tasks**

1. Start with deterministic policies that can be evaluated against the existing dependency graph: forbidden import edges, allowed dependency direction, cycle detection, and package-boundary constraints.
2. Define a versioned policy schema with stable policy IDs, severity, scope, exemptions, and explanatory output.
3. Define finding fingerprints using stable rule ID, normalized evidence/location, and repository identity. Avoid fingerprints that change on every line shift without reason.
4. Add historical states: open, fixed, regressed, suppressed, and accepted-risk.
5. Require suppression actor, reason, creation time, optional expiry, and audit event.
6. Ensure scans report incomplete coverage so a finding is not marked fixed merely because a file was not analyzed.
7. Add CLI output first; defer a dashboard until the data contract stabilizes.

**Tests and verification**

- Deterministic rule evaluation and stable fingerprint fixtures.
- Dependency cycle and forbidden edge tests.
- Finding open→fixed→regressed transitions.
- Suppression expiry and actor/reason validation.
- Partial scan does not silently close old findings.

**Acceptance criteria**

- Policy violations are deterministic, explainable, and traceable to concrete dependency edges/files.
- Finding history is stable across commits and distinguishes actual fixes from missing scan coverage.
- Suppression is explicit, auditable, and optionally expiring.

---

## 5. Recommended delivery sequence

| Sequence | Issue | Priority | Parallelization | Exit condition |
|---:|---|---|---|---|
| 0 | FIQ-000 — Refresh baseline | P0 prerequisite | First | Exact SHA and verification baseline recorded |
| 1A | FIQ-010 — Container hardening | P1 | Parallel with 1B/1C | Both final images run non-root and pass smoke tests |
| 1B | FIQ-020 — Metrics access control | P1/P2 | Parallel with 1A | Unauthorized metrics access blocked |
| 1C | FIQ-040 — AI budgets | P2 | Parallel with 1A/1B | Whole-review budgets tested |
| 1D | FIQ-050 — Quality corpus | P2 | Parallel with 1A/1B/1C | Human-reviewed per-specialist benchmark available |
| 1E | FIQ-070 — Retention automation | P2 | Parallel after policy agreement | Dry-run and safe batch deletion pass |
| 2 | FIQ-030 — Live GitHub acceptance | P0 | After 1A/1B and staging setup | Every external acceptance row has evidence |
| 3 | FIQ-060 — Hosted worker AI | P1 | After FIQ-040/050 and privacy approval | Disabled by default; opt-in path passes quality/safety gates |
| 4A | FIQ-080 — Language adapters | P3 | Independent after stable design | TS/JS preserved; first new adapter contract-tested |
| 4B | FIQ-090 — Architecture policies/history | P3 | After FIQ-080 if polyglot policy scope applies | Deterministic policy and finding lifecycle tests pass |

## 6. Release gates

### Gate A — Current deterministic workflow

- `pnpm verify` passes.
- PostgreSQL 16/17 integration coverage remains enabled and passes.
- Queue lease/fencing, same-head serialization, stale-head handling, and lease-loss cancellation remain covered.
- Docker images run as non-root.
- Metrics are protected in the deployed network topology.

### Gate B — Hosted GitHub production acceptance

- Live signed webhook received by deployed HTTPS endpoint.
- Duplicate delivery is deduplicated.
- Durable queue claim and worker processing observed.
- Exact head SHA and added-line comment verified.
- Closed/draft/stale cases verified.
- Human reviewer evidence recorded.

### Gate C — Hosted AI enablement (only if selected)

- AI remains disabled by default.
- Provider credentials are stored in the approved secret manager.
- Source disclosure is explicit and approved.
- Aggregate input/model-call/output budgets are enforced.
- Expanded held-out corpus meets the approved quality threshold for every specialist.
- Provider failure, timeout, and lease loss preserve deterministic results and prevent unsafe publication.
- No source, provider response body, API key, or private key is exposed in queue payloads/logs/metrics.

### Gate D — Product expansion

- Unsupported-language coverage is visible in reports.
- New language adapters pass conformance tests.
- Architecture policies and finding history have stable contracts and auditability.

## 7. Required engineering artifacts per implementation issue

Every issue/PR must include:

1. **Gap ID:** `FI-00x` and implementation ID `FIQ-0xx`.
2. **Observed behavior:** exact source path and line(s), or operational evidence.
3. **Root cause:** demonstrated, not guessed.
4. **Scope:** files/packages expected to change and explicit non-goals.
5. **Tests:** failing regression test first where feasible, then implementation and passing test.
6. **Verification:** commands, versions, result summaries, and CI links.
7. **Security/privacy review:** especially for untrusted PR source, source disclosure, secrets, metrics, and retention.
8. **Documentation:** update README/operations/acceptance docs only where behavior changed.
9. **Status:** Designed / Implemented / CI-verified / Deployment-verified / Human-accepted.
10. **Residual risk:** anything not proven by the PR.

## 8. Suggested labels and tracking fields

Suggested labels: `area:reviewer`, `area:github`, `area:repository-intel`, `area:infra`, `area:security`, `area:operations`, `type:bug`, `type:hardening`, `type:acceptance`, `type:feature`, `priority:P0`, `priority:P1`, `priority:P2`, `priority:P3`.

Suggested issue fields: `gap_id`, `implementation_id`, `priority`, `evidence_status`, `dependencies`, `owner_type`, `acceptance_criteria`, `external_blocker`, `verification_link`, and `release_gate`.

## 9. Final execution recommendation

Start with FIQ-000, then run container hardening and metrics protection as independent PRs. In parallel, prepare the aggregate AI budget and evaluation corpus, but do not connect hosted AI until both pass. Once staging is hardened, execute the existing live GitHub acceptance checklist rather than rebuilding the queue. Keep polyglot indexing and architecture-governance work in a later product phase.

The target is a deterministic-first platform whose production claims are backed by real evidence. AI should extend that foundation under explicit policy and budgets, not bypass it.
