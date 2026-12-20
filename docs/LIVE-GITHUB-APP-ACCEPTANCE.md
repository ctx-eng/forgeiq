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
9. If AI review is in scope, run the separately approved live-provider gate with a redacted fixture.
10. Have a human reviewer inspect the synthetic findings and record approval.

## Acceptance Record

Do not record credentials, private keys, installation tokens, webhook bodies or repository source.

| Check | Evidence |
| --- | --- |
| App account and installation | Approved account; installation ID |
| Webhook durable enqueue | Delivery ID; HTTP `202`; inbox/job state |
| Worker claim and process | Claim, lease, acknowledgement or safe skip |
| Exact-head publication | Pull-request URL; 12-character head SHA; review ID |
| Added-line inline comment | File path and line; human review |
| Duplicate delivery suppression | Repeated delivery ID; duplicate outcome |
| Stale/closed/draft safety | Recorded outcome and current head |
| Human review | Reviewer identity; approval/dismissal |
| AI opt-in (if applicable) | Approved account/model; redacted fixture; quality gate |
