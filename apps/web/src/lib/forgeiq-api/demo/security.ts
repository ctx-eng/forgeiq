import type {
  SecurityFindingCategory,
  SecurityFindingRecord,
  SecurityFindingStatus,
  SecurityFindingStatusEvent,
  SecurityOverview,
  Severity,
} from "../types";
import { daysAgo, hoursAgo, lastDays, minutesAgo, stableHex } from "./utils";

export const PROVIDER_LABELS: Record<string, string> = {
  "github:dependabot": "GitHub Dependabot",
  "github:code-scanning": "GitHub Code Scanning",
  "github:secret-scanning": "GitHub Secret Scanning",
  sarif: "SARIF ingestion",
  "scanner:semgrep": "Semgrep (local)",
  "scanner:eslint": "ESLint (local)",
  "scanner:ruff": "Ruff (local)",
  "scanner:clippy": "Clippy (local)",
  "scanner:govet": "go vet (local)",
  "malware:osv": "OSV malware feed",
  "malware:blocklist": "Malware blocklist",
};

export const OPEN_SECURITY_STATUSES: SecurityFindingStatus[] = [
  "open",
  "triaged",
  "fix-proposed",
  "fix-validated",
  "pr-open",
];

interface FindingSeed {
  key: string;
  title: string;
  description: string;
  repository: string;
  commitSha?: string | null;
  category: SecurityFindingCategory;
  provider: string;
  severity: Severity;
  confidence: number;
  status: SecurityFindingStatus;
  path?: string;
  startLine?: number;
  endLine?: number;
  packageName?: string;
  affectedVersion?: string;
  fixedVersion?: string;
  ruleId?: string;
  references?: string[];
  recommendedAction: string;
  firstDetectedDaysAgo: number;
  lastSeenHoursAgo: number;
  alertId?: string;
  history?: { status: SecurityFindingStatus; at: string; actor: string; note: string }[];
}

const seeds: FindingSeed[] = [
  {
    key: "sf-001",
    title: "undici vulnerable to request smuggling via malformed chunked body",
    description:
      "undici before 6.21.0 accepts malformed chunked transfer encodings, which can smuggle a second request past a compliant intermediary. The GitHub transport in @forgeiq/github uses undici for all REST calls.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "dependency",
    provider: "github:dependabot",
    severity: "critical",
    confidence: 0.98,
    status: "fix-validated",
    packageName: "undici",
    affectedVersion: "6.19.2",
    fixedVersion: "6.21.0",
    ruleId: "GHSA-6r9h-4h7v-9x2m",
    references: ["https://github.com/advisories/GHSA-6r9h-4h7v-9x2m"],
    recommendedAction: "Update undici to 6.21.0 or later in packages/github.",
    firstDetectedDaysAgo: 6,
    lastSeenHoursAgo: 2,
    alertId: "412",
    history: [
      { status: "open", at: daysAgo(6), actor: "security-sync", note: "Imported from GitHub Dependabot alert 412." },
      { status: "fix-proposed", at: daysAgo(2), actor: "forgeiq-worker", note: "Remediation job J-1041 generated a dependency bump." },
      { status: "fix-validated", at: hoursAgo(5), actor: "forgeiq-worker", note: "Validation and independent review passed; awaiting human approval." },
    ],
  },
  {
    key: "sf-002",
    title: "Malicious postinstall script in npm package event-stream-utils",
    description:
      "OSV malware record MAL-2026-4417 reports an install hook in event-stream-utils@4.0.1 that reads npm credentials and posts them to a remote host. The package appears in the resolved dependency inventory for packages/benchmarks.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "malware",
    provider: "malware:osv",
    severity: "critical",
    confidence: 0.91,
    status: "open",
    packageName: "event-stream-utils",
    affectedVersion: "4.0.1",
    ruleId: "MAL-2026-4417",
    references: ["https://osv.dev/vulnerability/MAL-2026-4417"],
    recommendedAction: "Escalate to the security owner. Block retention and propose removal or replacement; do not run installs.",
    firstDetectedDaysAgo: 1,
    lastSeenHoursAgo: 3,
  },
  {
    key: "sf-003",
    title: "User-controlled sort column concatenated into SQL",
    description:
      "The repository intelligence query helper builds an ORDER BY clause by concatenating a sort key that originates from the CLI flag and the web query string. Values outside the allowlist are not rejected.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "code-security",
    provider: "github:code-scanning",
    severity: "critical",
    confidence: 0.93,
    status: "triaged",
    path: "packages/repository-intel/src/query.ts",
    startLine: 142,
    endLine: 149,
    ruleId: "js/sql-injection",
    references: ["https://codeql.github.com/codeql-query-help/javascript/js-sql-injection/"],
    recommendedAction: "Map sort keys through a server-side allowlist and parameterize the ORDER BY clause.",
    firstDetectedDaysAgo: 4,
    lastSeenHoursAgo: 6,
    alertId: "88",
    history: [
      { status: "open", at: daysAgo(4), actor: "security-sync", note: "Imported from GitHub code scanning alert 88." },
      { status: "triaged", at: hoursAgo(20), actor: "arjun-patel", note: "Confirmed reachable from web filters; remediation planned after J-1038." },
    ],
  },
  {
    key: "sf-004",
    title: "GitHub personal access token committed in scripts/release.sh",
    description:
      "A classic personal access token (ghp_…) is present in scripts/release.sh on the default branch and in two historical commits. GitHub secret scanning reported the secret as active.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "secret",
    provider: "github:secret-scanning",
    severity: "critical",
    confidence: 0.97,
    status: "open",
    path: "scripts/release.sh",
    startLine: 24,
    endLine: 24,
    ruleId: "github-pat",
    references: ["https://github.com/settings/tokens"],
    recommendedAction: "Revoke the token immediately, rotate it, and purge it from git history. ForgeIQ never commits replacement secrets.",
    firstDetectedDaysAgo: 0,
    lastSeenHoursAgo: 1,
    alertId: "17",
  },
  {
    key: "sf-005",
    title: "AWS access key found in committed .env history",
    description:
      "An AWS access key ID and secret appeared in an older revision of .env for gateway-edge. The key is now marked inactive by the provider, but the material remains in git history.",
    repository: "khulnasoft-bot/gateway-edge",
    commitSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    category: "secret",
    provider: "github:secret-scanning",
    severity: "high",
    confidence: 0.82,
    status: "triaged",
    path: ".env",
    startLine: 11,
    endLine: 12,
    ruleId: "aws-access-token",
    references: [],
    recommendedAction: "Confirm the key stays revoked, remove it from history, and add pre-commit secret scanning.",
    firstDetectedDaysAgo: 9,
    lastSeenHoursAgo: 30,
    alertId: "9",
    history: [
      { status: "open", at: daysAgo(9), actor: "security-sync", note: "Imported from GitHub secret scanning alert 9." },
      { status: "triaged", at: daysAgo(7), actor: "sam-okafor", note: "Provider marks the key inactive; history purge scheduled." },
    ],
  },
  {
    key: "sf-006",
    title: "Path traversal when reading a SARIF document path",
    description:
      "The SARIF reader resolves a caller-supplied file path with path.resolve but does not verify that the resolved path stays inside the analyzed repository root.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "code-security",
    provider: "sarif",
    severity: "high",
    confidence: 0.88,
    status: "fix-validated",
    path: "packages/security/src/sarif.ts",
    startLine: 86,
    endLine: 94,
    ruleId: "javascript.lang.security.audit.path-traversal",
    references: ["https://semgrep.dev/r/javascript.lang.security.audit.path-traversal"],
    recommendedAction: "Resolve and verify the SARIF path against the repository root before reading.",
    firstDetectedDaysAgo: 3,
    lastSeenHoursAgo: 8,
    history: [
      { status: "open", at: daysAgo(3), actor: "security-sync", note: "Ingested from semgrep SARIF report." },
      { status: "fix-proposed", at: daysAgo(2), actor: "forgeiq-worker", note: "Remediation job J-1038 generated a code patch." },
      { status: "fix-validated", at: hoursAgo(22), actor: "forgeiq-worker", note: "All validation checks passed." },
      { status: "fix-validated", at: hoursAgo(7), actor: "maya-chen", note: "Job approved; ready to publish as a draft fix PR." },
    ],
  },
  {
    key: "sf-007",
    title: "Non-null assertion on rule lookup in SARIF adapter",
    description:
      "ruleIndex is used with a non-null assertion after an optional lookup, which throws for sparse rules arrays instead of falling back to the ruleId in the result.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "code-quality",
    provider: "scanner:eslint",
    severity: "low",
    confidence: 0.84,
    status: "open",
    path: "packages/security/src/sarif.ts",
    startLine: 61,
    endLine: 61,
    ruleId: "@typescript-eslint/no-non-null-assertion",
    references: [],
    recommendedAction: "Guard the lookup and fall back to result.ruleId when the rule is absent.",
    firstDetectedDaysAgo: 5,
    lastSeenHoursAgo: 7,
  },
  {
    key: "sf-008",
    title: "json5 prototype pollution in parse()",
    description:
      "json5 before 2.2.4 allows a crafted __proto__ key to pollute Object.prototype when parsing manifests. Present as a dev dependency used by the benchmark manifest loader.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "dependency",
    provider: "github:dependabot",
    severity: "high",
    confidence: 0.95,
    status: "pr-open",
    packageName: "json5",
    affectedVersion: "2.2.2",
    fixedVersion: "2.2.4",
    ruleId: "GHSA-9c47-m6qq-7p4h",
    references: ["https://github.com/advisories/GHSA-9c47-m6qq-7p4h"],
    recommendedAction: "Bump json5 to 2.2.4.",
    firstDetectedDaysAgo: 5,
    lastSeenHoursAgo: 4,
    alertId: "398",
    history: [
      { status: "open", at: daysAgo(5), actor: "security-sync", note: "Imported from GitHub Dependabot alert 398." },
      { status: "fix-proposed", at: daysAgo(1), actor: "forgeiq-worker", note: "Remediation job J-1036 generated a dependency bump." },
      { status: "fix-validated", at: hoursAgo(12), actor: "forgeiq-worker", note: "Validation and independent review passed." },
      { status: "pr-open", at: hoursAgo(9), actor: "arjun-patel", note: "Approved and published as draft fix PR #481." },
    ],
  },
  {
    key: "sf-009",
    title: "esbuild development server allows cross-origin requests",
    description:
      "esbuild 0.19.11 development server does not validate the Origin header, letting any website read responses from a locally running dev server.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "dependency",
    provider: "github:dependabot",
    severity: "medium",
    confidence: 0.9,
    status: "fix-validated",
    packageName: "esbuild",
    affectedVersion: "0.19.11",
    fixedVersion: "0.25.0",
    ruleId: "GHSA-67mh-4wv8-2f99",
    references: ["https://github.com/advisories/GHSA-67mh-4wv8-2f99"],
    recommendedAction: "Upgrade esbuild to 0.25.0 (major bump; verify plugin compatibility).",
    firstDetectedDaysAgo: 8,
    lastSeenHoursAgo: 9,
    alertId: "389",
    history: [
      { status: "open", at: daysAgo(8), actor: "security-sync", note: "Imported from GitHub Dependabot alert 389." },
      { status: "fix-proposed", at: daysAgo(2), actor: "forgeiq-worker", note: "Remediation job J-1040 generated a dependency bump." },
      { status: "fix-validated", at: hoursAgo(16), actor: "forgeiq-worker", note: "Validation passed, including sandbox install and typecheck." },
    ],
  },
  {
    key: "sf-010",
    title: "rustls-webpki panic on malformed certificate CRL",
    description:
      "rustls-webpki 0.102.4 panics while parsing a certificate revocation list with a malformed authority key identifier, reachable from the gateway TLS client.",
    repository: "khulnasoft-bot/gateway-edge",
    commitSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    category: "dependency",
    provider: "sarif",
    severity: "high",
    confidence: 0.91,
    status: "fix-proposed",
    packageName: "rustls-webpki",
    affectedVersion: "0.102.4",
    fixedVersion: "0.102.8",
    ruleId: "RUSTSEC-2026-0042",
    references: ["https://rustsec.org/advisories/RUSTSEC-2026-0042"],
    recommendedAction: "Update rustls-webpki to 0.102.8 in Cargo.lock.",
    firstDetectedDaysAgo: 2,
    lastSeenHoursAgo: 12,
    history: [
      { status: "open", at: daysAgo(2), actor: "security-sync", note: "Ingested from cargo-audit SARIF report." },
      { status: "fix-proposed", at: hoursAgo(19), actor: "forgeiq-worker", note: "Remediation job J-1033 planned a dependency bump." },
    ],
  },
  {
    key: "sf-011",
    title: "Unvalidated provider header used to build Redis key",
    description:
      "The retry controller concatenates the x-gateway-provider header directly into a Redis key without validating it against the provider allowlist.",
    repository: "khulnasoft-bot/gateway-edge",
    commitSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    category: "code-security",
    provider: "scanner:semgrep",
    severity: "high",
    confidence: 0.86,
    status: "fix-validated",
    path: "crates/router/src/retry.rs",
    startLine: 71,
    endLine: 72,
    ruleId: "rust.lang.security.redis-key-injection",
    references: [],
    recommendedAction: "Validate the provider header against configured providers and namespace keys by tenant.",
    firstDetectedDaysAgo: 1,
    lastSeenHoursAgo: 10,
    history: [
      { status: "open", at: daysAgo(1), actor: "security-sync", note: "Ingested from local semgrep run on PR #128." },
      { status: "fix-proposed", at: hoursAgo(20), actor: "forgeiq-worker", note: "Remediation job J-1034 generated a code patch." },
      { status: "fix-validated", at: hoursAgo(4), actor: "forgeiq-worker", note: "Static checks and independent review passed; sandbox not configured." },
    ],
  },
  {
    key: "sf-012",
    title: "Panic reachable from streaming tool-call index",
    description:
      "CodeQL reports an out-of-bounds slice index panic in the OpenAI-compatible streaming adapter when the upstream tool-call index exceeds the accumulator length.",
    repository: "khulnasoft-bot/gateway-edge",
    commitSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    category: "code-security",
    provider: "github:code-scanning",
    severity: "medium",
    confidence: 0.8,
    status: "triaged",
    path: "crates/providers/src/openai_compat.rs",
    startLine: 118,
    endLine: 120,
    ruleId: "rust/uncontrolled-slice-index",
    references: [],
    recommendedAction: "Use bounds-checked access and return ProviderError::InvalidChunk for unknown indexes.",
    firstDetectedDaysAgo: 3,
    lastSeenHoursAgo: 14,
    alertId: "91",
    history: [
      { status: "open", at: daysAgo(3), actor: "security-sync", note: "Imported from GitHub code scanning alert 91." },
      { status: "triaged", at: daysAgo(2), actor: "sam-okafor", note: "Tracked with PR #126; remediation attempt failed sandbox tests." },
    ],
  },
  {
    key: "sf-013",
    title: "PyPI token pattern in worker test fixture",
    description:
      "A string matching a PyPI upload token appears in apps/worker/config.py. GitHub reports the secret as inactive; the value is a deliberately fake fixture used in unit tests.",
    repository: "khulnasoft-bot/alert-ingest",
    commitSha: "5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e",
    category: "secret",
    provider: "github:secret-scanning",
    severity: "critical",
    confidence: 0.58,
    status: "dismissed",
    path: "apps/worker/config.py",
    startLine: 17,
    endLine: 17,
    ruleId: "pypi-apikey",
    references: [],
    recommendedAction: "Verify the token is not valid; if valid, revoke immediately.",
    firstDetectedDaysAgo: 11,
    lastSeenHoursAgo: 48,
    alertId: "4",
    history: [
      { status: "open", at: daysAgo(11), actor: "security-sync", note: "Imported from GitHub secret scanning alert 4." },
      { status: "dismissed", at: daysAgo(10), actor: "diego-ramos", note: "False positive: fixture string 'pypi-AgEIcHlwaS5vcmc-test-fixture', not a live token." },
    ],
  },
  {
    key: "sf-014",
    title: "Raw secret value persisted in normalized finding evidence",
    description:
      "The GitHub secret scanning mapper copies alert.secret_scanning.secret into evidence.references, persisting live secret material in the findings store and reports.",
    repository: "khulnasoft-bot/alert-ingest",
    commitSha: "5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e",
    category: "code-security",
    provider: "sarif",
    severity: "high",
    confidence: 0.89,
    status: "fix-validated",
    path: "packages/security/src/github-alerts.ts",
    startLine: 236,
    endLine: 238,
    ruleId: "semgrep.secret-material-in-finding",
    references: [],
    recommendedAction: "Remove secret material from evidence and redact the preserved provider payload.",
    firstDetectedDaysAgo: 2,
    lastSeenHoursAgo: 7,
    history: [
      { status: "open", at: daysAgo(2), actor: "security-sync", note: "Ingested from PR #64 SARIF run." },
      { status: "fix-proposed", at: daysAgo(1), actor: "forgeiq-worker", note: "Remediation job J-1039 generated a code patch." },
      { status: "fix-validated", at: hoursAgo(11), actor: "forgeiq-worker", note: "Validation and independent review passed." },
    ],
  },
  {
    key: "sf-015",
    title: "Typosquatted package reqeusts declared in requirements.txt",
    description:
      "requirements.txt lists reqeusts==2.31.0, a typosquat of requests. OSV malware feed reports an exfiltration payload in its setup.py for the last 3 releases.",
    repository: "khulnasoft-bot/alert-ingest",
    commitSha: "5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e",
    category: "malware",
    provider: "malware:osv",
    severity: "high",
    confidence: 0.74,
    status: "triaged",
    packageName: "reqeusts",
    affectedVersion: "2.31.0",
    ruleId: "MAL-2026-3901",
    references: ["https://osv.dev/vulnerability/MAL-2026-3901"],
    recommendedAction: "Escalate for human review. Confirm whether the dependency was installed and rotate any credentials present in the build environment.",
    firstDetectedDaysAgo: 2,
    lastSeenHoursAgo: 18,
    history: [
      { status: "open", at: daysAgo(2), actor: "security-sync", note: "Imported from OSV malware feed." },
      { status: "triaged", at: hoursAgo(21), actor: "forgeiq-worker", note: "Escalated in remediation job J-1032; malware findings are never auto-patched." },
    ],
  },
  {
    key: "sf-016",
    title: "braces ReDoS in expand()",
    description:
      "braces before 3.0.3 is vulnerable to regular expression denial of service when expanding crafted brace patterns in glob inputs.",
    repository: "khulnasoft-bot/forgeiq",
    commitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    category: "dependency",
    provider: "github:dependabot",
    severity: "low",
    confidence: 0.92,
    status: "resolved",
    packageName: "braces",
    affectedVersion: "3.0.2",
    fixedVersion: "3.0.3",
    ruleId: "GHSA-grv7-fg5c-xmjg",
    references: ["https://github.com/advisories/GHSA-grv7-fg5c-xmjg"],
    recommendedAction: "Bump braces to 3.0.3.",
    firstDetectedDaysAgo: 14,
    lastSeenHoursAgo: 50,
    alertId: "371",
    history: [
      { status: "open", at: daysAgo(14), actor: "security-sync", note: "Imported from GitHub Dependabot alert 371." },
      { status: "fix-proposed", at: daysAgo(6), actor: "forgeiq-worker", note: "Remediation job J-1028 generated a dependency bump." },
      { status: "fix-validated", at: daysAgo(5), actor: "forgeiq-worker", note: "Validation passed." },
      { status: "pr-open", at: daysAgo(5), actor: "maya-chen", note: "Fix PR #477 published." },
      { status: "resolved", at: daysAgo(3), actor: "github-app", note: "Fix PR #477 merged." },
    ],
  },
  {
    key: "sf-017",
    title: "Symlinked file escapes workspace guard during artifact collection",
    description:
      "The collect step validates paths with filepath.Rel, which is lexical only. A symlink created inside the patched workspace can point outside the mount and be read into collected artifacts.",
    repository: "khulnasoft-bot/sandbox-runner",
    commitSha: "77aa88bb99cc00dd11ee22ff33aa44bb55cc66dd",
    category: "code-security",
    provider: "github:code-scanning",
    severity: "high",
    confidence: 0.9,
    status: "fix-proposed",
    path: "internal/sandbox/collect.go",
    startLine: 91,
    endLine: 96,
    ruleId: "go/path-injection",
    references: [],
    recommendedAction: "Resolve symlinks with EvalSymlinks and re-check containment before reading.",
    firstDetectedDaysAgo: 1,
    lastSeenHoursAgo: 15,
    alertId: "12",
    history: [
      { status: "open", at: daysAgo(1), actor: "security-sync", note: "Imported from GitHub code scanning alert 12." },
      { status: "fix-proposed", at: hoursAgo(13), actor: "forgeiq-worker", note: "Remediation job J-1035 is validating a code patch." },
    ],
  },
  {
    key: "sf-018",
    title: "Go stdlib net/url parsing issue in sandbox runner base image",
    description:
      "The sandbox-runner image is built with Go 1.23.1, which is affected by an incorrect parsing of hostnames with invalid characters in net/url. Fixed in Go 1.23.4.",
    repository: "khulnasoft-bot/sandbox-runner",
    commitSha: "77aa88bb99cc00dd11ee22ff33aa44bb55cc66dd",
    category: "dependency",
    provider: "github:dependabot",
    severity: "medium",
    confidence: 0.88,
    status: "resolved",
    packageName: "stdlib",
    affectedVersion: "go1.23.1",
    fixedVersion: "go1.23.4",
    ruleId: "GHSA-2x4m-7v8p-9q3r",
    references: ["https://github.com/advisories/GHSA-2x4m-7v8p-9q3r"],
    recommendedAction: "Update the golang base image to 1.23.4.",
    firstDetectedDaysAgo: 7,
    lastSeenHoursAgo: 26,
    alertId: "9",
    history: [
      { status: "open", at: daysAgo(7), actor: "security-sync", note: "Imported from GitHub Dependabot alert 9." },
      { status: "fix-proposed", at: daysAgo(2), actor: "forgeiq-worker", note: "Remediation job J-1037 generated a Dockerfile base image bump." },
      { status: "fix-validated", at: daysAgo(2), actor: "forgeiq-worker", note: "Sandbox build passed; independent review passed." },
      { status: "fix-validated", at: daysAgo(1), actor: "lena-ortiz", note: "Approved remediation job J-1037 after verifying the new image digest." },
      { status: "pr-open", at: daysAgo(1), actor: "lena-ortiz", note: "Fix PR #34 published." },
      { status: "resolved", at: hoursAgo(9), actor: "github-app", note: "Fix PR #34 merged." },
    ],
  },
  {
    key: "sf-019",
    title: "Slack webhook URL committed in Helm values",
    description:
      "helm/forgeiq/values.yaml contains a Slack incoming webhook URL used by alert notifications. GitHub secret scanning marked the secret as active.",
    repository: "khulnasoft-bot/infra-live",
    commitSha: "3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d",
    category: "secret",
    provider: "github:secret-scanning",
    severity: "high",
    confidence: 0.88,
    status: "open",
    path: "helm/forgeiq/values.yaml",
    startLine: 42,
    endLine: 42,
    ruleId: "slack-webhook-url",
    references: [],
    recommendedAction: "Revoke the webhook in Slack, add a rotated value through the secret manager, and purge it from values.yaml history. Never commit the replacement secret.",
    firstDetectedDaysAgo: 0,
    lastSeenHoursAgo: 5,
    alertId: "11",
  },
  {
    key: "sf-020",
    title: "Overly broad s3:* action in deploy role policy",
    description:
      "infra/iam/deploy-role.tf grants s3:* on Resource \"*\" to the deployment role. The deploy job only writes build artifacts to the artifacts bucket.",
    repository: "khulnasoft-bot/infra-live",
    commitSha: "3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d",
    category: "code-quality",
    provider: "scanner:semgrep",
    severity: "low",
    confidence: 0.9,
    status: "open",
    path: "infra/iam/deploy-role.tf",
    startLine: 21,
    endLine: 21,
    ruleId: "terraform.aws.security.aws-iam-policy-wildcard-action",
    references: [],
    recommendedAction: "Scope the policy to s3:PutObject and s3:GetObject on the artifacts bucket (addressed by PR #19).",
    firstDetectedDaysAgo: 2,
    lastSeenHoursAgo: 6,
  },
];

function buildStatusHistory(seed: FindingSeed): SecurityFindingStatusEvent[] {
  if (seed.history && seed.history.length > 0) return seed.history;
  const events: SecurityFindingStatusEvent[] = [
    {
      status: "open",
      at: daysAgo(seed.firstDetectedDaysAgo),
      actor: "security-sync",
      note: `Imported from ${PROVIDER_LABELS[seed.provider] ?? seed.provider}.`,
    },
  ];
  if (seed.status !== "open") {
    events.push({
      status: seed.status,
      at: hoursAgo(seed.lastSeenHoursAgo),
      actor: "forgeiq-worker",
      note:
        seed.status === "fix-proposed"
          ? "Remediation job generated a patch; awaiting validation."
          : seed.status === "fix-validated"
            ? "Validation and independent review passed; awaiting human approval."
            : seed.status === "pr-open"
              ? "Fix PR published and awaiting review."
              : seed.status === "triaged"
                ? "Finding triaged for remediation."
                : "Status updated by the sync worker.",
    });
  }
  return events;
}

function buildFinding(seed: FindingSeed): SecurityFindingRecord {
  const history = buildStatusHistory(seed);
  const lastEvent = history[history.length - 1];
  const firstDetectedAt = daysAgo(seed.firstDetectedDaysAgo);
  return {
    id: `sf-${stableHex(seed.key, 10)}`,
    fingerprint: stableHex(`khulnasoft|${seed.provider}|${seed.alertId ?? seed.ruleId ?? seed.key}|${seed.repository}`),
    repository: seed.repository,
    commitSha: seed.commitSha ?? null,
    category: seed.category,
    source: {
      provider: seed.provider,
      label: PROVIDER_LABELS[seed.provider] ?? seed.provider,
      alertId: seed.alertId,
      externalUrl: seed.key === "sf-001" ? "https://github.com/khulnasoft-bot/forgeiq/security/dependabot/412" : undefined,
    },
    severity: seed.severity,
    confidence: seed.confidence,
    title: seed.title,
    description: seed.description,
    location:
      seed.path || seed.packageName
        ? {
            path: seed.path,
            startLine: seed.startLine,
            endLine: seed.endLine,
            packageName: seed.packageName,
          }
        : undefined,
    evidence: {
      ruleId: seed.ruleId,
      affectedVersion: seed.affectedVersion,
      fixedVersion: seed.fixedVersion,
      references: seed.references ?? [],
    },
    status: seed.status,
    recommendedAction: seed.recommendedAction,
    createdAt: firstDetectedAt,
    updatedAt: lastEvent?.at ?? hoursAgo(seed.lastSeenHoursAgo),
    lastSeenAt: hoursAgo(seed.lastSeenHoursAgo),
    firstDetectedAt,
    statusHistory: history,
  };
}

export const securityFindings: SecurityFindingRecord[] = seeds.map(buildFinding);

export const securityFindingByKey: Record<string, SecurityFindingRecord> = {};
seeds.forEach((seed, index) => {
  const finding = securityFindings[index];
  if (finding) securityFindingByKey[seed.key] = finding;
});

export function findSecurityFinding(id: string): SecurityFindingRecord | undefined {
  return securityFindings.find((finding) => finding.id === id);
}

export const DEFAULT_GATE_SEVERITY: Severity = "critical";

export function buildSecurityOverview(
  findings: SecurityFindingRecord[] = securityFindings,
  gateMinSeverity: Severity = DEFAULT_GATE_SEVERITY
): SecurityOverview {
  const severityCounts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const categoryCounts: Record<SecurityFindingCategory, number> = {
    malware: 0,
    dependency: 0,
    "code-security": 0,
    secret: 0,
    "code-quality": 0,
  };
  const providerMap = new Map<string, { label: string; count: number; open: number }>();
  const repoMap = new Map<string, { critical: number; high: number; medium: number; low: number; open: number }>();

  let openFindings = 0;
  for (const finding of findings) {
    const isOpen = OPEN_SECURITY_STATUSES.includes(finding.status);
    const providerEntry = providerMap.get(finding.source.provider) ?? {
      label: finding.source.label,
      count: 0,
      open: 0,
    };
    providerEntry.count += 1;
    if (isOpen) providerEntry.open += 1;
    providerMap.set(finding.source.provider, providerEntry);

    const repoEntry = repoMap.get(finding.repository) ?? { critical: 0, high: 0, medium: 0, low: 0, open: 0 };
    if (isOpen) {
      openFindings += 1;
      repoEntry.open += 1;
      if (finding.severity === "critical") repoEntry.critical += 1;
      else if (finding.severity === "high") repoEntry.high += 1;
      else if (finding.severity === "medium") repoEntry.medium += 1;
      else if (finding.severity === "low") repoEntry.low += 1;
      severityCounts[finding.severity] += 1;
      categoryCounts[finding.category] += 1;
    }
    repoMap.set(finding.repository, repoEntry);
  }

  const severityRank: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
  const openViolations = findings.filter(
    (finding) =>
      OPEN_SECURITY_STATUSES.includes(finding.status) &&
      severityRank[finding.severity] >= severityRank[gateMinSeverity]
  ).length;

  const trend = lastDays(30).map((date, index) => {
    const wave = Math.sin(index / 4.2);
    const ramp = index / 29;
    return {
      date,
      critical: Math.max(1, Math.round(2 + ramp * 1.6 + wave * 0.4)),
      high: Math.max(2, Math.round(5 + ramp * 2 + Math.cos(index / 5) * 1.2)),
      medium: Math.max(3, Math.round(7 + Math.sin(index / 6) * 1.5 + ramp)),
      low: Math.max(2, Math.round(5 + Math.cos(index / 7) * 1.4 + ramp * 0.6)),
    };
  });

  const activity: SecurityOverview["activity"] = [
    {
      id: "sync-1",
      at: minutesAgo(22),
      provider: "github:dependabot",
      repository: "khulnasoft-bot/forgeiq",
      description: "Synced 14 Dependabot alerts · 1 new, 3 updated, 10 unchanged.",
      outcome: "synced",
    },
    {
      id: "sync-2",
      at: minutesAgo(35),
      provider: "github:secret-scanning",
      repository: "khulnasoft-bot/infra-live",
      description: "Synced 2 secret scanning alerts · 1 new active secret.",
      outcome: "synced",
    },
    {
      id: "sync-3",
      at: hoursAgo(1),
      provider: "github:secret-scanning",
      repository: "khulnasoft-bot/forgeiq",
      description: "Synced 3 secret scanning alerts · 1 new active secret (github-pat).",
      outcome: "synced",
    },
    {
      id: "sync-4",
      at: hoursAgo(2),
      provider: "malware:osv",
      repository: "khulnasoft-bot/forgeiq",
      description: "OSV malware feed queried for 38 packages · 1 malicious record matched.",
      outcome: "synced",
    },
    {
      id: "sync-5",
      at: hoursAgo(3),
      provider: "github:code-scanning",
      repository: "khulnasoft-bot/gateway-edge",
      description: "Synced 3 code scanning alerts · 1 triaged, 2 unchanged.",
      outcome: "synced",
    },
    {
      id: "sync-6",
      at: hoursAgo(5),
      provider: "malware:osv",
      repository: "khulnasoft-bot/alert-ingest",
      description: "OSV malware feed matched reqeusts==2.31.0 (typosquat).",
      outcome: "synced",
    },
    {
      id: "sync-7",
      at: hoursAgo(8),
      provider: "github:dependabot",
      repository: "khulnasoft-bot/infra-live",
      description: "Skipped: Dependabot alerts are not enabled for this repository.",
      outcome: "skipped",
    },
    {
      id: "sync-8",
      at: hoursAgo(11),
      provider: "scanner:semgrep",
      repository: "khulnasoft-bot/gateway-edge",
      description: "Local semgrep SARIF ingestion · 2 findings updated.",
      outcome: "synced",
    },
    {
      id: "sync-9",
      at: hoursAgo(14),
      provider: "github:code-scanning",
      repository: "khulnasoft-bot/alert-ingest",
      description: "Sync failed: installation token lacks code scanning read access.",
      outcome: "failed",
    },
  ];

  return {
    severityCounts,
    categoryCounts,
    providerCounts: Array.from(providerMap.entries())
      .map(([provider, entry]) => ({ provider, ...entry }))
      .sort((a, b) => b.count - a.count),
    repositoryCounts: Array.from(repoMap.entries())
      .map(([repository, counts]) => ({ repository, ...counts }))
      .sort((a, b) => b.open - a.open),
    trend,
    activity,
    gate: {
      minSeverity: gateMinSeverity,
      openViolations,
      passed: openViolations === 0,
    },
    lastSyncAt: minutesAgo(22),
    totalFindings: findings.length,
    openFindings,
  };
}

export const openSecurityFindingsCount = (findings: SecurityFindingRecord[]): number =>
  findings.filter((finding) => OPEN_SECURITY_STATUSES.includes(finding.status)).length;
