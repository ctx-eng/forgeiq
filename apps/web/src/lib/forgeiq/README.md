# ForgeIQ server integration layer

Server-only application service layer between the Next.js web console and the
ForgeIQ PostgreSQL stores. Browser components never import this directory
directly; they call the `/api/forgeiq/*` route handlers or receive data from a
server component.

```
Browser / RSC
   │
   ▼
app/api/forgeiq/*            routeHandler: request id, logs, errors, origin check
   │
   ▼
lib/forgeiq/services/*       ForgeIQ application service layer
   ├─ security.ts            PostgresSecurityFindingsStore + read queries
   ├─ remediation.ts         PostgresRemediationJobStore + publishRemediationJob
   ├─ operations.ts          PostgresGitHubReviewQueue + queue read queries
   ├─ audit.ts               platform audit table + remediation_audit
   └─ dashboard.ts           live metrics derived from the above
   │
   ▼
ForgeIQ PostgreSQL           (existing package-managed tables)
```

## Reused ForgeIQ packages

| Module | Package |
| --- | --- |
| Security findings store, types | `@forgeiq/security` (`PostgresSecurityFindingsStore`, `SecurityFinding`) |
| Remediation job store, state machine, publish | `@forgeiq/remediation` (`PostgresRemediationJobStore`, `transition`, `publishRemediationJob`, `PostgresRemediationAuditLog`) |
| Review queue snapshot + dead-letter replay | `@forgeiq/github` (`PostgresGitHubReviewQueue.getOperationalSnapshot`, `requeueDeadLetter`) |
| Severity contract | `@forgeiq/contracts` (`ReviewSeverity`) |

## Environment variables

| Variable | Purpose |
| --- | --- |
| `FORGEIQ_POSTGRES_URL` (or `DATABASE_URL`) | PostgreSQL connection for all live reads/writes. Absent → every screen shows **Unavailable**, never fabricated numbers. |
| `FORGEIQ_WEB_AUTH_MODE` | `local-dev` (default outside production) or `unconfigured`. Production always resolves to `unconfigured` until a real identity provider is wired — privileged routes then fail closed with `AUTH_NOT_CONFIGURED`. |
| `FORGEIQ_WEB_DEV_ROLE` | Local-dev role: `owner`, `admin`, `developer`, `security-reviewer`, `read-only` (default). |
| `FORGEIQ_GITHUB_PUBLISH_TOKEN` | Server-only token used to publish an approved remediation fix PR. Absent → `GITHUB_NOT_CONFIGURED`. |
| `FORGEIQ_REMEDIATION_BASE_REF` | Base branch for fix PRs and staleness checks (default `main`). |
| `FORGEIQ_SECURITY_GATE_SEVERITY` | Gate threshold (default `high`). |
| `FORGEIQ_SECURITY_STALE_DAYS` | Age before an open finding is reported stale (default `14`). |
| `FORGEIQ_AI_REVIEW_OPT_IN` | AI review stays opt-in; being configured is not enough. |

## Routes

| Method | Route | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/api/forgeiq/status` | none (capability metadata only) | DB reachability, auth mode, configured integrations. |
| GET | `/api/forgeiq/dashboard` | `dashboard:read` | Live metrics; unsupported metrics return `value: null`, `availability: "unavailable"`. |
| GET | `/api/forgeiq/security/findings` | `security:read` | Filters, search, sort, pagination. |
| GET/POST | `/api/forgeiq/security/findings/:fingerprint` | `security:read` / `security:dismiss` | POST dismisses and audits. |
| GET | `/api/forgeiq/security/overview` | `security:read` | Aggregates + gate evaluation. |
| GET | `/api/forgeiq/remediation/jobs` | `remediation:read` | Filters + pagination. |
| GET | `/api/forgeiq/remediation/jobs/:id` | `remediation:read` | Full job record. |
| POST | `/api/forgeiq/remediation/jobs/:id/decision` | `remediation:approve` | `{ decision: "approve" }` or `{ decision: "reject", reason }`; enforces state machine + validation gates. |
| POST | `/api/forgeiq/remediation/jobs/:id/publish` | `remediation:publish` | Approved only; verifies base commit freshness (stale → 409); rejects duplicates; calls `publishRemediationJob`. |
| GET | `/api/forgeiq/operations/queue` | `queue:read` | Queue overview + paginated jobs. |
| POST | `/api/forgeiq/operations/queue/:id/replay` | `queue:replay` | Body `{ confirm: true }`; reuses `requeueDeadLetter`; audited. |
| GET | `/api/forgeiq/audit` | `audit:read` | Merged platform audit + `remediation_audit`. |

Responses use `{ data, meta: { requestId, pagination? } }`; errors use
`{ error: { code, message, requestId, details? } }`.

## Permissions

Roles: `owner`, `admin`, `developer`, `security-reviewer`, `read-only`.
Permissions are enforced in `authorize()` on the server for every route; the UI
only hides controls for convenience.

## New storage object

`forgeiq_platform_audit` (created on demand by `audit.ts`) is the smallest
compatible audit abstraction for web-originated privileged operations:

```
id, at, actor, actor_role, action, resource_type, resource_id, repository, outcome, metadata
```

Payloads are redacted (`redactAuditValue`) before insert so tokens, keys, and
connection strings cannot enter audit rows.

## Honest gaps (not implemented yet)

- **Production identity provider** — no user accounts, orgs, or memberships exist
  in the ForgeIQ engine. Production fails closed.
- **Pull requests / review results** — review outputs are not persisted to
  PostgreSQL by the engine yet, so the PR inbox, review workspace, and review
  history still use the demo provider. Only the review *queue* is live.
- **AI usage telemetry** — model call records are not stored in PostgreSQL yet.
- **GitHub App installation status** — reported only from environment presence.
- **Authentication for `/api/forgeiq/status`** — intentionally public capability
  metadata (no secrets, no data).
