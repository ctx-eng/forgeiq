# Configuring a GitHub App for ForgeIQ

This guide walks through creating and configuring a GitHub App for ForgeIQ — covering PR review automation **and** the security intelligence / automated fix-PR features (`security-sync`, `security-remediate`, `security-publish`, `security-track`).

> **Permission principle:** grant the minimum scopes each feature needs. The review workflow is read-mostly; the remediation workflow needs write access. If you only run reviews, skip the write permissions.

## 1. Create the GitHub App

1. Go to **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App** (or your organization’s settings).
2. Fill in the basics:
   - **GitHub App name** — must be globally unique (e.g. `forgeiq-<org>`). If you see "Name is already in use" but no such app exists, an organization with that name owns it.
   - **Homepage URL** — your project/docs URL.
   - **Webhook** — enable and set the URL to your deployed receiver, e.g. `https://<host>/webhooks/github` (see `apps/webhook`). For local-only development you can leave it disabled and use the CLI commands directly.
   - **Webhook secret** — generate a strong random value; you will need it as `FORGEIQ_GITHUB_WEBHOOK_SECRET`.
3. Click **Create GitHub App**.

## 2. Repository permissions

Under **Permissions → Repository permissions**, grant only what you use:

| Permission | Access | Needed for |
| --- | --- | --- |
| Metadata | Read | Always required by GitHub |
| Contents | Read | PR review, security sync, remediation |
| Contents | **Write** | `security-publish` fix branches/commits |
| Pull requests | Read | PR metadata and file patches |
| Pull requests | Write | Publishing review comments **and** fix PRs |
| Checks | Write | Review check runs; `forgeiq/remediation-validation` check on fix heads |
| Dependabot alerts | Read | `security-sync` Dependabot ingestion |
| Code scanning alerts | Read | `security-sync` code-scanning/SARIF ingestion |
| Secret scanning alerts | Read | `security-sync` secret-scanning ingestion |

> The alert-reading permissions appear under **Permissions → Repository permissions → Security events** (Dependabot alerts, Code scanning alerts, Secret scanning alerts) depending on your GitHub plan. Without them, `security-sync` returns 403/404 for those providers — use `--providers none` for local-only SARIF/malware runs meanwhile.

Under **Subscribe to events**, enable:

- `Pull request` — required for the review worker.
- `Push` (optional) — if you want sync triggers on commits.

## 3. Generate credentials

On the app’s settings page:

1. Note the **App ID**.
2. Scroll to **Private keys → Generate a private key**. GitHub downloads a `.pem` file — store it in your secret manager, never in the repo.
3. Copy the **Client ID** if your host uses OAuth flows (not needed for installation-token auth).

## 4. Install the app

1. Open the app’s public page (`https://github.com/apps/<app-slug>`) → **Install App** (or **Install App** in the org settings).
2. Choose **Only select repositories** and pick a test repository first.
3. After installation, GitHub redirects you back — note the **Installation ID** (visible in the URL as `installation_id=<n>` or via `GET /user/installations` with a JWT).

## 5. Configure environment variables

```bash
# App identity (from steps 3–4)
FORGEIQ_GITHUB_APP_ID="123456"
FORGEIQ_GITHUB_INSTALLATION_ID="789012"
FORGEIQ_GITHUB_APP_PRIVATE_KEY="<contents of the .pem, or use _FILE variant>"
FORGEIQ_GITHUB_WEBHOOK_SECRET="<webhook secret from step 1>"
FORGEIQ_GITHUB_APP_LOGIN="<app-slug>[bot]"   # publisher identity for reviews

# Findings + remediation stores
FORGEIQ_SECURITY_FINDINGS_PATH="./security-findings.jsonl"   # or FORGEIQ_SECURITY_STORE=postgres
FORGEIQ_REMEDIATION_STORE="postgres"                          # or a JSONL path / unset for in-memory
FORGEIQ_POSTGRES_URL="postgresql://..."                        # required for postgres stores/queue

# Feature tokens (CLI alternative to App auth)
GITHUB_TOKEN="<PAT or installation token>"
```

Secret values may also be provided via `_FILE` variants (`FORGEIQ_GITHUB_APP_PRIVATE_KEY_FILE`, etc.) through `EnvironmentSecretManager`.

## 6. Verify the setup

```bash
# 1. Sync security alerts for a repository (read-only check)
forgeiq security-sync --owner <owner> --repository <repo> \
  --providers dependabot,code-scanning,secret-scanning \
  --store ./security-findings.jsonl

# 2. Generate validated remediation patches locally
forgeiq security-remediate --owner <owner> --repository <repo> \
  --repo /path/to/checkout \
  --store ./security-findings.jsonl \
  --job-store ./remediation-jobs.jsonl

# 3. Publish approved fixes as draft PRs (needs write scopes)
forgeiq security-publish --owner <owner> --repository <repo> \
  --job-store ./remediation-jobs.jsonl --approve \
  --token-env GITHUB_TOKEN

# 4. Track fix PRs until merge → finding resolved
forgeiq security-track --owner <owner> --repository <repo> \
  --job-store ./remediation-jobs.jsonl --store ./security-findings.jsonl \
  --token-env GITHUB_TOKEN
```

Expected outcomes:

- `security-sync` prints a summary with findings grouped by category/severity/status/provider.
- `security-remediate` produces `validated` jobs for dependency findings with a `fixedVersion`; malware/secret findings report `escalated`.
- `security-publish` creates `forgeiq/fix-*` branches and **draft** PRs (use `--ready` to publish ready-for-review).
- `security-track` reports each published PR’s state and marks findings `resolved` on merge.

## 7. Webhook receiver (review automation)

For the PR-review worker, point the app webhook at the deployed receiver:

```bash
FORGEIQ_POSTGRES_URL="postgresql://..." \
FORGEIQ_GITHUB_WEBHOOK_SECRET="<webhook secret>" \
FORGEIQ_GITHUB_APP_ID="<app-id>" \
FORGEIQ_GITHUB_APP_PRIVATE_KEY="<pem>" \
pnpm --filter @forgeiq/webhook start
```

The receiver verifies `x-hub-signature-256`, deduplicates by delivery ID, and enqueues review jobs. See `docs/GITHUB-APP.md` for the full intake/worker contract and `docs/PRODUCTION-OPERATIONS.md` for deployment.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `403`/`404` on Dependabot alerts | Missing **Dependabot alerts: Read** permission, or alerts disabled on the repo |
| `403` on secret/code-scanning alerts | Missing the corresponding security-events permission |
| `security-publish` fails creating refs | App lacks **Contents: Write** or **Pull requests: Write** |
| Check run not appearing | App lacks **Checks: Write** |
| Webhook `401` | `FORGEIQ_GITHUB_WEBHOOK_SECRET` mismatch — re-copy the secret from app settings |
| "Name is already in use" | Another app or org owns the name — pick a different slug |

## Security notes

- The private key and webhook secret are the app’s crown jewels — store them in a secret manager, rotate per `docs/GITHUB-APP.md` § Credential rotation.
- Installation tokens are short-lived and created per operation; never persist them.
- ForgeIQ never merges its own remediation PRs; human review and branch protection always apply.
