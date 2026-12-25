# ForgeIQ web API layer

> **Server integration layer (Phase 2, in progress):** `apps/web/src/lib/forgeiq/`
> now provides the server-side ForgeIQ service layer and `/api/forgeiq/*` BFF
> routes backed by the real PostgreSQL stores (security findings, remediation
> jobs, review queue, audit, live dashboard metrics). The `/app/operations`
> screen is fully live; remaining screens still consume the demo provider below
> until they are migrated to the live layer. See `../forgeiq/README.md`.

The dashboard talks to the ForgeIQ backend **only** through the `ForgeIQApi`
interface in `client.ts`. Today the only implementation is the demo provider
(`demo/client.ts`), which serves deterministic fixtures built from the existing
backend contracts:

| Web model | Backend source of truth |
| --- | --- |
| `ReviewFinding`, `Severity`, `FindingCategory`, `ReviewRunSummary` | `@forgeiq/contracts` (`CodeReviewResult`, `ReviewFinding`, `ReviewModelCallUsage`) |
| `SecurityFindingRecord`, `SecurityOverview` | `@forgeiq/security` (`SecurityFinding`, `SecurityFindingsSummary`, `SecurityGateResult`) |
| `RemediationJobRecord` | `@forgeiq/remediation` (`RemediationJob`, `ValidationReport`, `ReviewReport`, `Publication`) |
| `Repository`, `DependencyGraphNode` | `@forgeiq/repository-intel` (`RepositoryIndex`, `WorkspacePackage`, architecture policies) |
| `GitHubIntegrationStatus` | `@forgeiq/github` App manifest, installation token, webhook inbox |

## Demo mode

`getForgeIQApi()` returns `demoForgeIQApi` (`mode: "demo"`). Every screen shows
a **Demo data** marker. Mutations that require a backend (dismissing a finding,
approving a remediation job, publishing a fix PR, saving settings) are applied
only in local UI state and always report a demo-mode outcome — they never claim
a GitHub operation succeeded.

Fixture timestamps are generated relative to module load so the snapshot always
reads as recent; fingerprints are deterministic, non-cryptographic hex strings
for display only.

## Contracts a production adapter must implement

These endpoints **do not exist yet**; do not treat them as live integrations.
A backend adapter implementing `ForgeIQApi` should be wired through server-only
routes (or server components) once the following browser-facing endpoints are
provided by the ForgeIQ services:

### Organizations & repositories
- `GET /api/orgs` → organization list for the signed-in user.
- `GET /api/orgs/:org/repositories` → repository inventory with last index/review timestamps, workspace package map, dependency graph, policy evaluation.
- `GET /api/orgs/:org/repositories/:id` → repository detail + recent commits + index coverage (`RepositoryIndex.languageCoverage`, `cache`).

### Pull requests & reviews
- `GET /api/orgs/:org/pull-requests?state=&reviewStatus=&repository=` → PR inbox rows from `GitHubPullRequestSnapshot` + latest `CodeReviewResult`.
- `GET /api/orgs/:org/pull-requests/:id/review` → `PRReviewDetail`: review summary, merge risk, specialist results, findings, file diffs (`GitHubPullRequestFile.patch`), `ReviewModelUsageSummary`.
- `POST /api/orgs/:org/pull-requests/:id/review` → enqueue a fresh review run (durable queue; returns run id).
- `GET /api/orgs/:org/reviews` → review run summaries.
- `POST /api/assistant` → optional AI assistant backed by the configured `ReviewModelProvider`; the demo route in `src/app/api/assistant/route.ts` returns deterministic answers from fixtures.

### Security findings
- `GET /api/orgs/:org/security/findings` → persisted `SecurityFinding` rows from `PostgresSecurityFindingsStore`.
- `GET /api/orgs/:org/security/overview` → `SecurityFindingsSummary`, gate result, provider sync reports, trend/delta (`SecuritySyncTrend`).
- `POST /api/orgs/:org/security/sync` → trigger `syncRepositorySecurityAlerts` (server-side credentials only).

### Remediation
- `GET /api/orgs/:org/remediation/jobs` → `RemediationJob` rows from the job store.
- `GET /api/orgs/:org/remediation/jobs/:id` → job + plan + patch + `ValidationReport` + `ReviewReport` + publication.
- `POST /api/orgs/:org/remediation/jobs/:id/approve` → validated → approved (audited, requires an authenticated human).
- `POST /api/orgs/:org/remediation/jobs/:id/reject` → validated → rejected (audited, reason required).
- `POST /api/orgs/:org/remediation/jobs/:id/publish` → approved → published via `publishRemediationJob` (draft PR; never auto-merge; never publishes secret findings; malware must be escalated).

### GitHub integration
- `GET /api/orgs/:org/github/installation` → real GitHub App installation state, permissions, repositories, webhook deliveries, sync schedule. **The UI must show "not connected" unless this endpoint confirms an installation.**

### Settings
- `GET/PUT /api/orgs/:org/settings/ai` → provider configuration and routing. API keys are write-only: submit to the server, never return or log them.
- `GET/PUT /api/orgs/:org/settings/policies/review` → review policy document + current policy evaluation.
- `GET/PUT /api/orgs/:org/settings/policies/security` → security policy (approval, stale patch, malware, disclosure).
- `GET/PUT /api/orgs/:org` and `GET /api/orgs/:org/members` → organization settings and members.
- `GET/POST /api/orgs/:org/invitations`, `DELETE /api/orgs/:org/invitations/:id` → pending invitations (email, role, inviter, expiry) and revocation.
- `PATCH /api/orgs/:org/members/:id`, `DELETE /api/orgs/:org/members/:id` → role changes and removals. Both must be audited, must refuse to remove or demote the last owner, and must revoke repository access immediately.
- `GET /api/orgs/:org/audit` → remediation audit log + review/security audit events (`remediation_audit` table and worker logs).

## Safety rules mirrored by the UI

- AI review is **opt-in** (`aiReviewOptIn: false` default), and the AI provider settings page reflects that.
- Human approval is required before publishing any fix PR; the UI never offers a "merge" action.
- Secret findings never get an automated patch PR — the recommendation is revocation and rotation.
- Malware findings always escalate to a human; no sandbox install or automatic patch is offered.
- Stale patches (base commit moved) are rejected at publish time.
- Validation checks display recorded results only; demo fixtures never present a green check without a matching check record.
