# ForgeIQ — AI Security Intelligence & Automated Fix PRs

**Ticket:** AI-powered repository security and code-quality intelligence — continuous vulnerability detection, malicious-dependency identification, GitHub security-alert monitoring, and verified remediation pull requests.

**Governing principle:** Detect deterministically, reason with AI, validate independently, and publish only authorized fixes.

**Architectural decision:** Do not build another AI code-review engine. Extend the existing reviewer, provider adapters, evidence validation, GitHub integration, and durable queue. The expansion moves from `AI code review → findings` to `continuous security intelligence → verified findings → AI remediation → tested fix branch → pull request`.

## Current state

- Repository: TypeScript monorepo (pnpm + turbo), Node.js 22+, v0.2.4
- Existing foundations: repository intelligence, dependency graph, incremental indexing, AI specialist review (incl. security), deterministic finding validation, OpenAI-compatible model adapters, GitHub App auth, webhook inbox + durable Postgres queue, PR review automation
- Phase 1 delivered in `ba0840b`: `@forgeiq/security` package + `forgeiq security-sync` CLI

## Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| Phase 1 — Security foundation (P0) | SEC-001…SEC-007 | ✅ Complete (`ba0840b`) |
| Phase 2 — Malware & code quality (P1) | SEC-008…SEC-011, QLT-001…QLT-004 | 🔶 In progress |
| Phase 3 — AI remediation (P1) | AI-001…AI-007 | ✅ Complete |
| Phase 4 — Automated fix PRs (P1) | PR-001…PR-007 | ✅ Complete (poll-based tracking; permission audit pending) |
| Phase 5 — Production readiness (P2) | OPS-001…OPS-007 | ⬜ Pending |

## Phase 1 — Security foundation (DONE)

Delivered:

- `packages/security/src/types.ts` — normalized `SecurityFinding` contract (category, source attribution, severity, confidence, location, evidence, status lifecycle, preserved provider payload)
- `packages/security/src/fingerprint.ts` — stable SHA-256 fingerprints (`repository | provider | alertId`, ruleId+path+line fallback)
- `packages/security/src/github-alerts.ts` — Dependabot + code-scanning adapters, pagination, severity/state mapping, injectable fetch
- `packages/security/src/store.ts` — `SecurityFindingsStore` with InMemory / JSONL / Postgres implementations
- `packages/security/src/sync.ts` — idempotent sync + reconciliation; upstream-disappeared findings reported stale, never auto-dismissed
- `packages/security/src/report.ts` — markdown/JSON sync reports
- CLI: `forgeiq security-sync --owner <o> --repository <r> [--providers …] [--store <path>|postgres]`

Verified: 21 new tests pass; `pnpm build` + `pnpm test` green (20/20 turbo tasks).

## Phase 2 — Malware & code quality (P1) — IN PROGRESS

Delivered so far:

- [x] SEC-011 SARIF 2.1.0 ingestion (`sarif.ts` → `code-security`/`code-quality` findings, ruleIndex resolution, `security-severity` + level mapping, VCS commit attribution)
- [x] Secret scanning alerts adapter (`github:secret-scanning`, validity→confidence, `secret` category)
- [x] SEC-008 Malware intelligence provider interface (`MalwareIntelligenceProvider`)
- [x] SEC-009 `BlocklistMalwareProvider` + npm manifest inventory (`malware.ts`, node_modules/dist skipped)
- [x] Local ingestion wired into `security-sync`: `--sarif <files>`, `--malware [--blocklist <json>]`, `--providers none` for local-only runs
- [x] Human `dismissed` status is now sticky across syncs
- [x] SEC-010 CycloneDX 1.5 SBOM export (`sbom.ts`, `--sbom <path>`; declared ranges, not resolved versions)
- [x] QLT-002 `QualityScannerAdapter` contract + ESLint JSON adapter (`scanners.ts`, `--eslint <files>`)
- [x] QLT-003 Findings summary metrics (by category/severity/status/provider) in every sync report
- [x] QLT-004 Severity policy gate (`--gate-severity <sev>`, exit code 1 on open violations)

Remaining:

- [x] Lockfile-aware SBOM (resolved versions from pnpm/npm/yarn locks)
- [ ] Additional scanner adapters (Ruff, Clippy, go vet, Semgrep)
- [ ] External malware/threat-intel feed providers (OSV malware records, registry advisories) — interface ready, feeds not integrated
- [ ] Quality metrics trend reporting across syncs (history/delta, not just per-run summary)
- [ ] QLT-001 Audit existing deterministic quality rules — **done**: `reviewer/src/rules.ts` has 9 TS-compiler-API rules (5 security, 1 reliability, 2 maintainability, 1 correctness); no ESLint/Ruff/Clippy adapters, no duplication/dead-code/complexity metrics

**Exit criteria:** reproducible security and quality findings with source evidence.

## Phase 3 — AI remediation (P1) — COMPLETE

Delivered (`@forgeiq/remediation` package):

- [x] AI-001 Remediation contracts + strict state machine (`planned → patch-generated → validating → validated → approved → published`, plus `failed`/`rejected`/`escalated`)
- [x] AI-007 Remediation policy implementing the PR-generation table (malware/secret always escalate; dep bumps allowed; code patches off by default; path allowlist + size limits; approval required for all)
- [x] AI-002 Finding→remediation planner (`planRemediation`, deterministic, side-effect free)
- [x] AI-003 `PatchGenerator` interface + deterministic dependency-bump generator (format-preserving manifest rewrite, fixedVersion from advisory evidence, range-operator prefix preserved — `^4.17.20` → `^4.17.21`)
- [x] AI-005 Deterministic patch validation (non-empty, size, path allowlist, manifest parseability, dependency-scope verification against base files)
- [x] AI-006 Independent review pass (fingerprint linkage, state, validation-gate re-check)
- [x] Pipeline orchestration `runRemediationPipeline` → jobs stop at `validated`, never publish/merge
- [x] Batch reporting (`buildRemediationBatchReport`, markdown + JSON) and `forgeiq security-remediate` CLI command (dependency findings from the findings store → validated patches; `--finding` for single runs). Verified end-to-end against a fixture checkout.
- [x] Durable remediation job store (`RemediationJobStore`: InMemory/JSONL/Postgres `remediation_jobs` table) + `--job-store` CLI option; validated findings transition to `fix-validated`; re-runs skip already-remediated findings
- [x] AI-003 AI patch providers: `createAiPatchGenerator` wraps any `ReviewModelProvider` (OpenAI/Anthropic/Gemini) for `code-patch` actions — untrusted output filtered to target paths, then deterministic validation + independent review; `generators` per-action dispatch in the pipeline
- [x] CLI wiring: `security-remediate --allow-code-patch` (requires `--ai --model`) enables code-security/code-quality findings — loads referenced source files (≤256KB) as patch context, applies an expanded path allowlist policy, and routes `code-patch` plans to the AI generator while dependency bumps stay deterministic

Remaining:

- [x] AI-004 Isolated execution: `SandboxExecutor` interface + `DockerSandboxExecutor` (`--network none`, read-only rootfs, tmpfs `/tmp`, non-root user, memory/CPU/PID limits, hard timeout with container force-removal, workspace path-traversal guard). Pipeline `execution` option runs the patched workspace post-static-validation and appends a `sandbox-execution` check. CLI: `security-remediate --validate-command "<cmd>" [--sandbox-image <img>]`.
- [x] Test/lint/typecheck execution during validation via `--validate-command` (sandbox-first; note `--network none` means dependency installs can't run inside — use images with preinstalled toolchains/deps)
- [x] Lockfile regeneration: pipeline `lockfile` step runs a fixed command in the sandbox post-patch (bridge network for registry egress only), collects `package-lock.json`/`npm-shrinkwrap.json`/`yarn.lock`/`pnpm-lock.yaml`, merges them into the patch before validation. CLI: `security-remediate --regen-lockfile "<cmd>"`. Sandbox gained `collectPaths` (rw workspace only when collecting) and per-request `network` mode; lockfiles exempt from per-file size cap and excluded from dependency-scope JSON checks.
- [x] Worker integration: `runRemediationSweep` shared sweep (CLI `security-remediate` now delegates to it) + worker `FORGEIQ_REMEDIATION_*` config — periodic sweeps over `owner/name=/checkout` repos using the shared Postgres findings/job stores; optional AI code patches reuse the worker's review provider; sandbox validate/lockfile commands supported

## Phase 4 — Automated fix PRs (P1) — IN PROGRESS

Delivered:

- [x] PR-001/002/003 `publishFixPullRequest` in `@forgeiq/github` — Git Data API flow (tree → commit → ref → PR), draft-by-default, atomic multi-file patches, injectable fetch
- [x] PR-004 PR body includes action/rationale, per-check validation results, finding fingerprint reference, and safety notice
- [x] PR-006 Duplicate-PR protection (existing open PR for the head branch is reused) + stale-patch guard in `security-publish` (skips when patch base ≠ base head unless `--allow-stale`)
- [x] `publishRemediationJob` — enforces `approved` state + passed validation/review before publishing; transitions job to `published` with branch/commit/PR metadata
- [x] `forgeiq security-publish` — `--approve` (validated→approved), `--ready` (non-draft), `--allow-stale`, `--finding`; updates findings to `pr-open`

- [x] PR-005 `createRemediationCheckRun` publishes a `forgeiq/remediation-validation` success check run on the fix head commit (advisory, linked to the PR); best-effort during publish
- [x] PR-007 `forgeiq security-track` polls published fix PRs via `fetchPullRequestMergeState`; merged PRs stamp `publication.mergedAt` and move findings to `resolved` (poll-based; webhook-driven tracking remains an option)
- [x] GitHub App permission audit: manifest now requests `contents:write` + `pull_requests:write` + `checks:write` (fix publishing) and `vulnerability_alerts`/`code_scanning_alerts`/`secret_scanning_alerts` read (alert ingestion). Fixed a real bug: `dependabot_alerts` is not a valid GitHub App permission — the correct slug is `vulnerability_alerts`

## Phase 5 — Production readiness (P2)

- [x] OPS-002 Remediation audit logs — `RemediationAuditLog` (InMemory/JSONL/Postgres `remediation_audit` table); events for sweep outcomes, approvals, publishes, skips, merges, dead-letters; CLI `--audit <path>|postgres` on security-remediate/publish/track; worker always audits to Postgres
- [x] OPS-003 Retry/recovery/dead-letter — failed jobs retry on subsequent sweeps with grafted history (attempt counts accumulate); `maxAttempts` (default 3, `--max-attempts`, `FORGEIQ_REMEDIATION_MAX_ATTEMPTS`) dead-letters exhausted findings with a `sweep.dead-letter` audit event; terminal `escalated`/`rejected` states no longer retry; targeted `--finding` reruns bypass dead-letter
- [x] OPS-001 Security sync monitoring — periodic `syncRepositorySecurityAlerts` sweeps in the worker (`FORGEIQ_SECURITY_SYNC_ENABLED`, interval/REPOS/PROVIDERS/GATE_SEVERITY), structured `security_sync_sweep_complete` logs per repo with provider/findings/stale/gate status, per-repo failures isolated and logged
- [x] OPS-004 Tenant/repository permission isolation — sync credential is configurable per deployment: read-only PAT via `FORGEIQ_SECURITY_SYNC_TOKEN_ENV` (recommended, isolates sync from write creds) or scoped GitHub App installation token via `FORGEIQ_SECURITY_SYNC_INSTALLATION_ID` (least-privilege read perms); synced repos are an explicit allowlist, credentials never logged
- [x] OPS-005 Cost/execution budgets — `maxFindings` per sweep (deferred candidates reported), `DockerSandboxExecutor.maxExecutions` shared across lockfile+validation runs, `FORGEIQ_REMEDIATION_MAX_FINDINGS_PER_SWEEP`/`MAX_SANDBOX_RUNS` worker env, CLI `--max-findings`/`--max-sandbox-runs`; AI patch calls bounded by maxFindings (1 model call per code finding)
- [ ] OPS-006 End-to-end GitHub App acceptance tests
- [x] OPS-007 Security and AI remediation benchmarks — `@forgeiq/benchmarks` package (`pnpm bench`): deterministic synthetic workloads measuring fingerprint hashing, SARIF parsing, findings-store upserts, remediation planning, dependency patch generation, patch validation, the full static pipeline, and an end-to-end sweep over a temp checkout; reports ops/sec + p50/p95/p99 latency and JSON detail

## Trust boundaries (mandatory for Phases 3–4)

1. Isolated execution for untrusted repository code — containers, not just timeouts
2. Source files, comments, READMEs, dependency metadata are untrusted AI input
3. Separate alert-read permissions from branch-write/PR-create permissions
4. Patch path allowlists; CPU/memory/time/egress limits
5. No GitHub tokens or model credentials exposed to repository code
6. Explicit approval for high-risk changes; full audit trail
7. Remediation bound to original commit SHA; stale patches rejected
8. **No autonomous merging** — branch protection and human review preserved

## PR generation policy

| Finding | Automated action |
| --- | --- |
| Vulnerable dep, safe upgrade | Dependency-update PR |
| Missing security validation | Code patch PR |
| Insecure API usage | Minimal remediation PR |
| Code-quality issue | Quality improvement PR |
| Confirmed malicious dep | Block retention; propose removal/replacement |
| Uncertain malware finding | Escalate to human review |
| Secret exposure | Recommend revocation; never commit replacement secrets |

## Release gates

| Metric | Target |
| --- | --- |
| Alert ingestion completeness | 100% of supported fixtures |
| Duplicate findings | 0 |
| Source attribution | 100% |
| Critical finding evidence | 100% |
| Patch validation | 100% of published fix PRs |
| Unauthorized PR creation / stale patches / autonomous merges | 0 |
| Security regression tests | All pass |

Required adversarial scenarios: duplicate webhook delivery, revoked tokens, rate limits, malware false ±, prompt injection via repo content, breaking upgrades, patches introducing new vulns, malicious install scripts, worker crashes mid-remediation, concurrent remediation on same commit, repo drift during patching, failed CI.

## Known follow-ups

- Webhook ingestion of `dependabot_alert` / `code_scanning_alert` / `secret_scanning_alert` events (sync is currently pull-based; push events can reuse the durable queue)
- Install-script/suspicious-behavior heuristics for malware detection (blocklist is name-based only)
- SARIF findings from dropped `--sarif` inputs are not tracked as stale (local ingestions are opt-in per run)
