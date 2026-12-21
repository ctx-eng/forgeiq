# Live GitHub App Acceptance Checklist

Run this checklist in an approved disposable repository. Do not use a repository containing real
secrets or source that may not be posted to GitHub.

## Configuration

1. Create or select a GitHub App and install it only on the disposable repository.
2. Use the minimum permissions:
   - Pull requests: Read and write.
   - Contents: Read-only.
   - Metadata: Read-only.
3. Subscribe to `pull_request`.
4. Configure the HTTPS webhook receiver and a separate webhook secret.
5. Provision the PostgreSQL queue and apply migrations `001` through `003`.
6. Deploy a worker that uses the App credentials and calls `runGitHubReviewWorkerOnce`.

## Execution

1. Open a non-draft disposable pull request with a known synthetic added line.
2. Configure the live-run environment and execute `pnpm test:live:github`.
3. Include `FORGEIQ_LIVE_GITHUB_WEBHOOK_URL` to send an actual signed webhook.
4. Redeliver the same delivery ID and confirm the webhook remains `202`/deduplicated.
5. Confirm the queue depth, claim and worker outcome from PostgreSQL or operator metrics.
6. Confirm the review commit is the PR head SHA and the inline comment is on an added line.
7. Repeat the runner and confirm the existing head-marker review prevents a duplicate review.
8. Confirm stale, closed and draft jobs are skipped or rejected according to the queue and publisher
   outcomes.
9. If check-run publishing is in scope, set `FORGEIQ_LIVE_GITHUB_CHECK_POLICY=advisory` (or `blocking`) so the runner also verifies check-run publication, duplicate suppression and stale-head rejection; the App installation then needs `checks:write`.
10. If AI review is in scope, run the separately approved live-provider gate with a redacted fixture.
11. Have a human reviewer inspect the synthetic findings and record approval.

## Acceptance Record

Do not record credentials, private keys, installation tokens, webhook bodies or repository source.

| Check | Evidence |
| --- | --- |
| App account and installation | **Blocked** - no approved disposable account or installation credentials were supplied. |
| Webhook durable enqueue | **Blocked** - no deployed HTTPS receiver or disposable delivery was available. |
| Worker claim and process | **Blocked** - no disposable PostgreSQL worker deployment was available for operator observation. |
| Exact-head publication | **Blocked** - no disposable pull request or human-reviewed review was available. |
| Added-line inline comment | **Blocked** - no synthetic pull request line or human review was available. |
| Duplicate delivery suppression | **Blocked** - no live repeated delivery ID was executed. |
| Stale/closed/draft safety | **Blocked** - the live runner has checks for these outcomes, but no live disposable PR was available to exercise them. |
| Check-run publication | **Blocked** - `FORGEIQ_LIVE_GITHUB_CHECK_POLICY` support exists in the live runner but no live disposable PR or `checks:write` installation was available. |
| Human review | **Blocked** - reviewer identity and approval/dismissal are pending external execution. |
| AI opt-in (if applicable) | **Not applicable** - no live AI provider review is required for the synthetic static finding. |

This record is intentionally not marked passed. Do not convert it to passed unless each live
check has real, sanitized evidence and a named human reviewer has approved the synthetic result.
