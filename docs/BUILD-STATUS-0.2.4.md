# ForgeIQ v0.2.4 — PostgreSQL Acceptance & Multi-worker Reliability

**Status:** implementation complete; CI-verified release candidate
**Branch:** `main`
**Latest verified CI:** GitHub Actions run [50622172636](https://github.com/khulnasoft-bot/forgeiq/actions/runs/50622172636), passed on 2026-12-20

## Scope

Validate the v0.2.3 durable queue against a real PostgreSQL server and exercise the complete webhook-to-review orchestration path.

## Added

- PostgreSQL 16 service container in GitHub Actions verification.
- Real integration suite creates and drops a disposable database, applying the queue and fencing migrations there before running.
- Concurrent duplicate delivery acceptance.
- Sixteen-worker distinct-claim acceptance using PostgreSQL row locking.
- Lease expiry recovery and stale owner acknowledgement/heartbeat rejection.
- Same-worker lease recovery with per-claim fencing tokens that reject stale acknowledgement, heartbeat and retry attempts.
- Same-head delivery serialization so concurrent distinct deliveries cannot publish duplicate reviews.
- Long-review lease-loss cancellation that aborts work and never acknowledges or retries the reclaimed job.
- Malformed-payload dead-lettering so one bad row cannot block later valid jobs.
- Claim attempt ceilings that prevent queued jobs from exceeding `maxAttempts`.
- `clock_timestamp()` lease arithmetic so lock-contended claims cannot commit already-expired leases.
- Fixed failure-code allowlist so raw exception text cannot be persisted.
- Exhausted lease dead-letter and operator replay acceptance.
- Signed webhook → transactional enqueue → claim → review worker → mocked review publisher → queue acknowledgement.
- `pg` is scoped to `@forgeiq/github` development dependencies; production callers still supply a compatible `PgPoolLike`.

## Verification gates

- [x] GitHub Actions PostgreSQL 16 and 17 integration suites pass (eleven integration scenarios).
- [x] The PostgreSQL acceptance suite runs ten repeated times on each supported major version.
- [x] Full workspace typecheck, test and build passes.
- [x] No skipped PostgreSQL tests in CI.
- [x] Concurrent delivery, claim, fencing and same-head serialization behavior is repeated to check for intermittent duplicate claims or publications.
- [x] The migrations and structural `PgPoolLike` adapter are exercised against PostgreSQL 16 and 17.
- [ ] **Blocked:** Perform a disposable GitHub App integration test with a human-reviewed PR.
  Approval is unavailable in this repository environment: no approved disposable repository,
  installed App credentials, deployed webhook receiver or human reviewer evidence was supplied.

## Boundary

The end-to-end integration test uses a real PostgreSQL database but mocks GitHub token exchange, PR snapshot retrieval and review publication. It does not deploy a webhook HTTP server, worker process supervisor or production GitHub App. No automatic approval or merge behavior is introduced.
