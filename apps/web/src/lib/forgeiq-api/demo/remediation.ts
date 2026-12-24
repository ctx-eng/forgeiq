import type {
  RemediationAction,
  RemediationJobRecord,
  RemediationState,
  RemediationValidationCheck,
  DiffLine,
} from "../types";
import { securityFindingByKey } from "./security";
import { minutesAgo, parseUnifiedDiff, shortSha } from "./utils";

const REPO_IDS: Record<string, string> = {
  "khulnasoft-bot/forgeiq": "repo-forgeiq",
  "khulnasoft-bot/gateway-edge": "repo-gateway-edge",
  "khulnasoft-bot/alert-ingest": "repo-alert-ingest",
  "khulnasoft-bot/sandbox-runner": "repo-sandbox-runner",
  "khulnasoft-bot/infra-live": "repo-infra-live",
  "khulnasoft-bot/design-tokens": "repo-design-tokens",
};

interface StandardCheckOptions {
  filesCount: number;
  additions: number;
  deletions: number;
  paths: string[];
  manifestDetail?: string;
  dependencyDetail?: string;
  staticDetail?: string;
  sandbox?: { passed: boolean; detail: string } | null;
  review: { passed: boolean; detail: string };
  staleDetail?: string;
}

function standardChecks(options: StandardCheckOptions): RemediationValidationCheck[] {
  const checks: RemediationValidationCheck[] = [
    {
      name: "Patch is non-empty",
      passed: options.filesCount > 0,
      detail: `${options.filesCount} file(s), +${options.additions} −${options.deletions} lines`,
    },
    {
      name: "Changed paths are allowed",
      passed: true,
      detail: `Target paths: ${options.paths.join(", ")}`,
    },
    {
      name: "Patch size is within policy",
      passed: true,
      detail: `${(2.4 + options.additions * 0.11).toFixed(1)} KB of 512 KB budget`,
    },
  ];
  if (options.manifestDetail) {
    checks.push({ name: "Manifest parses successfully", passed: true, detail: options.manifestDetail });
  }
  if (options.dependencyDetail) {
    checks.push({ name: "Dependency scope is verified", passed: true, detail: options.dependencyDetail });
  }
  checks.push({
    name: "Static checks pass",
    passed: true,
    detail: options.staticDetail ?? "TypeScript build completed with no errors",
  });
  if (options.sandbox) {
    checks.push({ name: "Sandbox execution passes", passed: options.sandbox.passed, detail: options.sandbox.detail });
  }
  checks.push({ name: "Independent review passes", passed: options.review.passed, detail: options.review.detail });
  checks.push({
    name: "Patch base matches head commit",
    passed: !options.staleDetail,
    detail: options.staleDetail ?? "Patch base SHA matches the target branch head.",
  });
  return checks;
}

const PACKAGE_JSON_GITHUB_BEFORE = `{
  "name": "@forgeiq/github",
  "version": "0.2.4",
  "private": true,
  "type": "module",
  "dependencies": {
    "@forgeiq/contracts": "workspace:*",
    "pg": "^8.16.3",
    "undici": "6.19.2"
  },
  "devDependencies": {
    "@types/pg": "^8.15.5"
  },
  "scripts": {
    "build": "tsc -b",
    "typecheck": "tsc -b --pretty false",
    "test": "node --test dist/*.test.js"
  }
}`;

const PACKAGE_JSON_GITHUB_AFTER = PACKAGE_JSON_GITHUB_BEFORE.replace('"undici": "6.19.2"', '"undici": "6.21.0"');

const BENCH_PACKAGE_JSON_BEFORE = `{
  "name": "@forgeiq/benchmarks",
  "version": "0.2.4",
  "private": true,
  "type": "module",
  "devDependencies": {
    "esbuild": "0.19.11",
    "json5": "2.2.2",
    "typescript": "^5.8.3"
  },
  "scripts": {
    "bench": "node dist/bench.js"
  }
}`;

const SARIF_TS_AFTER = `export async function readSarifDocument(filePath: string, repositoryRoot: string): Promise<SarifLog> {
  const resolved = path.resolve(filePath);
  const root = path.resolve(repositoryRoot);
  const relative = path.relative(root, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new SarifInputError(\`SARIF path escapes repository root: \${filePath}\`);
  }
  const raw = await readFile(resolved, "utf8");
  return JSON.parse(raw) as SarifLog;
}`;

const SECRET_MAPPING_AFTER = `export function mapSecretScanningAlert(alert: GitHubSecretScanningAlert): SecurityFinding {
  const validity = alert.secret_scanning.validity;
  const confidence = validity === "active" ? 0.95 : validity === "inactive" ? 0.4 : 0.7;
  return {
    // ...
    severity: "high",
    confidence,
    title: alert.secret_scanning.secret_type_display_name,
    description: "A " + alert.secret_scanning.secret_type_display_name + " was detected in the repository.",
    location: { path: alert.secret_scanning.location_details?.path },
    evidence: {
      ruleId: alert.secret_scanning.secret_type,
      references: alert.secret_scanning.resolution_url ? [alert.secret_scanning.resolution_url] : []
    },
    status: "open",
    payload: redactSecretScanningPayload(alert),
    createdAt: alert.created_at,
    updatedAt: alert.updated_at,
    lastSeenAt: alert.updated_at
  };
}`;

const COLLECT_GO_AFTER = `func (e *Executor) collectPaths(workspace string, patterns []string) ([]Collected, error) {
	var collected []Collected
	root, err := filepath.EvalSymlinks(workspace)
	if err != nil {
		return nil, err
	}
	for _, pattern := range patterns {
		matches, err := filepath.Glob(filepath.Join(workspace, pattern))
		if err != nil {
			return nil, err
		}
		for _, match := range matches {
			rel, err := filepath.Rel(workspace, match)
			if err != nil || strings.HasPrefix(rel, "..") {
				continue
			}
			resolved, err := filepath.EvalSymlinks(match)
			if err != nil || !strings.HasPrefix(resolved, root+string(os.PathSeparator)) {
				continue
			}
			data, err := os.ReadFile(resolved)
			if err != nil {
				return nil, err
			}
			collected = append(collected, Collected{Path: rel, Data: data})
		}
	}
	return collected, nil
}`;

const RETRY_RS_AFTER = `impl RetryController {
    pub async fn acquire(&self, provider: &str, tenant_id: &str) -> Result<Permit<'_>, RetryError> {
        let permit = self.semaphore.acquire().await?;
        if self.attempts.load(Ordering::Relaxed) >= self.max_attempts {
            return Err(RetryError::Exhausted);
        }
        self.attempts.fetch_add(1, Ordering::Relaxed);
        let provider = self.providers.resolve(provider).ok_or(RetryError::UnknownProvider)?;
        let key = format!("retry:{}:{}:{}", tenant_id, provider.name(), self.request_id);
        self.redis.incr(&key).await?;
        Ok(permit)
    }
}`;

const TOOL_STREAM_RS_AFTER = `pub async fn stream_tool_calls(stream: impl Stream<Item = Result<Bytes, ProviderError>>) -> Result<Vec<ToolCall>, ProviderError> {
    let mut accumulated: Vec<ToolCall> = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        if chunk.is_empty() {
            continue;
        }
        let delta = serde_json::from_slice::<ToolDelta>(&chunk)
            .map_err(|err| ProviderError::InvalidChunk(err.to_string()))?;
        if let Some(call) = delta.choices.first().and_then(|choice| choice.delta.tool_calls.first()) {
            let slot = accumulated.get_mut(call.index as usize).ok_or_else(|| {
                ProviderError::InvalidChunk(format!("tool call index {} out of range", call.index))
            })?;
            slot.name.push_str(&call.function.name);
            slot.arguments.push_str(&call.function.arguments);
        }
    }
    Ok(accumulated)
}`;

interface PatchFileSeed {
  path: string;
  content: string;
  diff: string;
}

interface JobSeed {
  id: string;
  findingKey: string;
  state: RemediationState;
  targetBranch?: string;
  baseCommitSha: string | null;
  createdMin: number;
  updatedMin: number;
  action: RemediationAction;
  rationale: string;
  targetPaths: string[];
  requiresApproval?: boolean;
  generator?: string;
  metadata?: Record<string, string>;
  patchFiles?: PatchFileSeed[];
  checks?: RemediationValidationCheck[];
  validationRanAtMin?: number;
  review?: { passed: boolean; ranAtMin: number; reviewer: string; findings: string[] } | null;
  approval?: {
    approvedBy?: string;
    approvedAtMin?: number;
    rejectedBy?: string;
    rejectedAtMin?: number;
    note?: string;
  };
  publication?: {
    branch: string;
    commitSha: string;
    pullRequestNumber: number;
    pullRequestUrl: string;
    publishedMin: number;
    mergedMin?: number;
  };
  history: { from: RemediationState | null; to: RemediationState; atMin: number; actor: string; note: string }[];
  attempts?: number;
  stale?: boolean;
}

function buildJob(seed: JobSeed): RemediationJobRecord {
  const finding = securityFindingByKey[seed.findingKey];
  if (!finding) throw new Error(`Unknown security finding for remediation job ${seed.id}`);

  const diffFiles: RemediationJobRecord["diffFiles"] = (seed.patchFiles ?? []).map((file) => ({
    path: file.path,
    lines: parseUnifiedDiff(file.diff) as DiffLine[],
    beforeLabel: `a/${file.path}`,
    afterLabel: `b/${file.path}`,
  }));

  let additions = 0;
  let deletions = 0;
  for (const file of diffFiles) {
    for (const line of file.lines) {
      if (line.kind === "add") additions += 1;
      if (line.kind === "del") deletions += 1;
    }
  }

  const patchFiles = seed.patchFiles ?? [];

  return {
    id: seed.id,
    repository: finding.repository,
    repositoryId: REPO_IDS[finding.repository] ?? "repo-forgeiq",
    targetBranch: seed.targetBranch ?? "main",
    finding: {
      fingerprint: finding.fingerprint,
      title: finding.title,
      severity: finding.severity,
      category: finding.category,
      source: finding.source.label,
    },
    state: seed.state,
    plan: {
      action: seed.action,
      rationale: seed.rationale,
      targetPaths: seed.targetPaths,
      requiresApproval: seed.requiresApproval ?? true,
    },
    baseCommitSha: seed.baseCommitSha,
    stale: seed.stale ?? false,
    patch:
      seed.patchFiles && seed.patchFiles.length > 0
        ? {
            generator: seed.generator ?? "deterministic:dependency-bump",
            baseCommitSha: seed.baseCommitSha,
            metadata: seed.metadata ?? {},
            files: seed.patchFiles.map((file) => ({ path: file.path, content: file.content })),
            additions,
            deletions,
          }
        : null,
    diffFiles,
    validation: seed.checks
      ? {
          passed: seed.checks.every((check) => check.passed),
          ranAt: minutesAgo(seed.validationRanAtMin ?? seed.updatedMin),
          checks: seed.checks,
        }
      : null,
    independentReview: seed.review
      ? {
          passed: seed.review.passed,
          ranAt: minutesAgo(seed.review.ranAtMin),
          reviewer: seed.review.reviewer,
          findings: seed.review.findings,
        }
      : null,
    approval: {
      required: seed.requiresApproval ?? true,
      approvedBy: seed.approval?.approvedBy ?? null,
      approvedAt: seed.approval?.approvedAtMin !== undefined ? minutesAgo(seed.approval.approvedAtMin) : null,
      rejectedBy: seed.approval?.rejectedBy ?? null,
      rejectedAt: seed.approval?.rejectedAtMin !== undefined ? minutesAgo(seed.approval.rejectedAtMin) : null,
      note: seed.approval?.note ?? null,
    },
    publication: seed.publication
      ? {
          branch: seed.publication.branch,
          commitSha: seed.publication.commitSha,
          pullRequestNumber: seed.publication.pullRequestNumber,
          pullRequestUrl: seed.publication.pullRequestUrl,
          publishedAt: minutesAgo(seed.publication.publishedMin),
          mergedAt: seed.publication.mergedMin !== undefined ? minutesAgo(seed.publication.mergedMin) : null,
        }
      : null,
    history: seed.history.map((entry) => ({
      from: entry.from,
      to: entry.to,
      at: minutesAgo(entry.atMin),
      actor: entry.actor,
      note: entry.note,
    })),
    attempts: seed.attempts ?? 1,
    createdAt: minutesAgo(seed.createdMin),
    updatedAt: minutesAgo(seed.updatedMin),
  };
}

const seeds: JobSeed[] = [
  {
    id: "J-1041",
    findingKey: "sf-001",
    state: "validated",
    baseCommitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    createdMin: 1800,
    updatedMin: 300,
    action: "dependency-bump",
    rationale:
      "Patch-level upgrade from undici 6.19.2 to 6.21.0 fixes the chunked-body request smuggling advisory. The change stays inside the declared dependency scope of @forgeiq/github and keeps the major version unchanged.",
    targetPaths: ["packages/github/package.json"],
    metadata: { dependencyName: "undici", fromVersion: "6.19.2", toVersion: "6.21.0", manifest: "packages/github/package.json" },
    patchFiles: [
      {
        path: "packages/github/package.json",
        content: PACKAGE_JSON_GITHUB_AFTER,
        diff: `@@ -9,7 +9,7 @@
   "dependencies": {
     "@forgeiq/contracts": "workspace:*",
     "pg": "^8.16.3",
-    "undici": "6.19.2"
+    "undici": "6.21.0"
   },
   "devDependencies": {`,
      },
    ],
    checks: standardChecks({
      filesCount: 1,
      additions: 1,
      deletions: 1,
      paths: ["packages/github/package.json"],
      manifestDetail: "package.json parsed · dependencies: 3 · undici 6.21.0",
      dependencyDetail: "undici is a declared dependency of @forgeiq/github · major version 6 unchanged",
      staticDetail: "tsc -b (all workspaces) passed with no errors",
      sandbox: { passed: true, detail: "pnpm install --frozen-lockfile && pnpm --filter @forgeiq/github test · exit 0 (18 passing)" },
      review: {
        passed: true,
        detail: "Independent review passed: version satisfies the advisory fixedVersion and stays within the declared dependency scope.",
      },
    }),
    validationRanAtMin: 305,
    review: { passed: true, ranAtMin: 302, reviewer: "forgeiq-independent-review", findings: [] },
    history: [
      { from: null, to: "planned", atMin: 1800, actor: "forgeiq-worker", note: "Planned dependency bump for Dependabot alert 412." },
      { from: "planned", to: "patch-generated", atMin: 1780, actor: "deterministic:dependency-bump", note: "Rewrote packages/github/package.json (range operator preserved)." },
      { from: "patch-generated", to: "validating", atMin: 320, actor: "forgeiq-worker", note: "Started static validation and sandbox install." },
      { from: "validating", to: "validated", atMin: 300, actor: "forgeiq-worker", note: "All checks passed. Awaiting human approval before publishing." },
    ],
  },
  {
    id: "J-1040",
    findingKey: "sf-009",
    state: "validated",
    baseCommitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    createdMin: 3600,
    updatedMin: 960,
    action: "dependency-bump",
    rationale:
      "Upgrade esbuild 0.19.11 → 0.25.0 to close GHSA-67mh-4wv8-2f99. This crosses a major version, so the sandbox runs the benchmark build to confirm plugin compatibility before approval.",
    targetPaths: ["packages/benchmarks/package.json"],
    metadata: { dependencyName: "esbuild", fromVersion: "0.19.11", toVersion: "0.25.0", manifest: "packages/benchmarks/package.json" },
    patchFiles: [
      {
        path: "packages/benchmarks/package.json",
        content: BENCH_PACKAGE_JSON_BEFORE.replace('"esbuild": "0.19.11"', '"esbuild": "0.25.0"'),
        diff: `@@ -6,7 +6,7 @@
   "type": "module",
   "devDependencies": {
-    "esbuild": "0.19.11",
+    "esbuild": "0.25.0",
     "json5": "2.2.2",
     "typescript": "^5.8.3"
   },`,
      },
    ],
    checks: standardChecks({
      filesCount: 1,
      additions: 1,
      deletions: 1,
      paths: ["packages/benchmarks/package.json"],
      manifestDetail: "package.json parsed · devDependencies: 3 · esbuild 0.25.0",
      dependencyDetail: "esbuild is a declared devDependency of @forgeiq/benchmarks · major change 0.19 → 0.25",
      staticDetail: "tsc -b (all workspaces) passed with no errors",
      sandbox: { passed: true, detail: "pnpm install && pnpm --filter @forgeiq/benchmarks build · exit 0 (bundle 412 KB)" },
      review: {
        passed: true,
        detail: "Independent review passed: sandbox build confirms plugin compatibility; sandbox-only dev dependency, not shipped.",
      },
    }),
    validationRanAtMin: 970,
    review: { passed: true, ranAtMin: 965, reviewer: "forgeiq-independent-review", findings: [] },
    history: [
      { from: null, to: "planned", atMin: 3600, actor: "forgeiq-worker", note: "Planned dependency bump for Dependabot alert 389." },
      { from: "planned", to: "patch-generated", atMin: 3580, actor: "deterministic:dependency-bump", note: "Rewrote packages/benchmarks/package.json." },
      { from: "patch-generated", to: "validating", atMin: 1010, actor: "forgeiq-worker", note: "Major version jump detected — sandbox build required by policy." },
      { from: "validating", to: "validated", atMin: 960, actor: "forgeiq-worker", note: "Sandbox build passed. Awaiting human approval." },
    ],
  },
  {
    id: "J-1039",
    findingKey: "sf-014",
    state: "validated",
    baseCommitSha: "5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e",
    createdMin: 1560,
    updatedMin: 660,
    action: "code-patch",
    rationale:
      "AI patch removes the raw secret from finding evidence and redacts the preserved provider payload before persistence. No change to how alerts are fetched or mapped.",
    targetPaths: ["packages/security/src/github-alerts.ts"],
    generator: "ai:anthropic/claude-sonnet-4-5",
    patchFiles: [
      {
        path: "packages/security/src/github-alerts.ts",
        content: SECRET_MAPPING_AFTER,
        diff: `@@ -232,7 +232,10 @@ export function mapSecretScanningAlert(alert: GitHubSecretScanningAlert): SecurityFinding {
-    evidence: { references: [alert.secret_scanning.secret ?? ""] },
+    evidence: {
+      ruleId: alert.secret_scanning.secret_type,
+      references: alert.secret_scanning.resolution_url ? [alert.secret_scanning.resolution_url] : []
+    },
     status: "open",
-    payload: alert,
+    payload: redactSecretScanningPayload(alert),
     createdAt: alert.created_at,`,
      },
    ],
    checks: standardChecks({
      filesCount: 1,
      additions: 5,
      deletions: 2,
      paths: ["packages/security/src/github-alerts.ts"],
      staticDetail: "tsc -b (packages/security) passed with no errors",
      sandbox: { passed: true, detail: "node --test packages/security/dist/github-alerts.test.js · 14 passing" },
      review: {
        passed: true,
        detail: "Independent review passed: secret field is absent from evidence and redacted from payload; no behaviour change for other fields.",
      },
    }),
    validationRanAtMin: 670,
    review: { passed: true, ranAtMin: 665, reviewer: "forgeiq-independent-review", findings: [] },
    history: [
      { from: null, to: "planned", atMin: 1560, actor: "forgeiq-worker", note: "Planned code patch for secret-material finding." },
      { from: "planned", to: "patch-generated", atMin: 1545, actor: "ai:anthropic/claude-sonnet-4-5", note: "Generated patch for packages/security/src/github-alerts.ts; output filtered to target paths." },
      { from: "patch-generated", to: "validating", atMin: 690, actor: "forgeiq-worker", note: "Static validation, sandbox tests, and independent review started." },
      { from: "validating", to: "validated", atMin: 660, actor: "forgeiq-worker", note: "All checks passed. Awaiting human approval." },
    ],
  },
  {
    id: "J-1038",
    findingKey: "sf-006",
    state: "approved",
    baseCommitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    createdMin: 2640,
    updatedMin: 420,
    action: "code-patch",
    rationale:
      "Validate that a resolved SARIF document path stays inside the repository root before reading it, closing the path traversal reported by semgrep.",
    targetPaths: ["packages/security/src/sarif.ts"],
    generator: "ai:openai/gpt-5",
    patchFiles: [
      {
        path: "packages/security/src/sarif.ts",
        content: SARIF_TS_AFTER,
        diff: `@@ -84,8 +84,16 @@ export async function readSarifDocument(filePath: string, repositoryRoot: string) {
-  const resolved = path.resolve(filePath);
-  const raw = await readFile(resolved, "utf8");
+  const resolved = path.resolve(filePath);
+  const root = path.resolve(repositoryRoot);
+  const relative = path.relative(root, resolved);
+  if (relative.startsWith("..") || path.isAbsolute(relative)) {
+    throw new SarifInputError(\`SARIF path escapes repository root: \${filePath}\`);
+  }
+  const raw = await readFile(resolved, "utf8");
   return JSON.parse(raw) as SarifLog;
 }`,
      },
    ],
    checks: standardChecks({
      filesCount: 1,
      additions: 7,
      deletions: 2,
      paths: ["packages/security/src/sarif.ts"],
      staticDetail: "tsc -b (packages/security) passed with no errors",
      sandbox: { passed: true, detail: "node --test packages/security/dist/sarif.test.js · 18 passing (includes escapes-root case)" },
      review: {
        passed: true,
        detail: "Independent review passed: containment check rejects parent traversal and absolute paths; new test covers the traversal case.",
      },
    }),
    validationRanAtMin: 1140,
    review: { passed: true, ranAtMin: 1130, reviewer: "forgeiq-independent-review", findings: [] },
    approval: {
      approvedBy: "maya-chen",
      approvedAtMin: 420,
      note: "Verified the containment check and the new test. Publish as a draft fix PR targeting main.",
    },
    history: [
      { from: null, to: "planned", atMin: 2640, actor: "forgeiq-worker", note: "Planned code patch for semgrep path-traversal finding." },
      { from: "planned", to: "patch-generated", atMin: 2600, actor: "ai:openai/gpt-5", note: "Generated patch for packages/security/src/sarif.ts." },
      { from: "patch-generated", to: "validating", atMin: 1170, actor: "forgeiq-worker", note: "Running static validation and sandbox tests." },
      { from: "validating", to: "validated", atMin: 1140, actor: "forgeiq-worker", note: "All checks passed." },
      { from: "validated", to: "approved", atMin: 420, actor: "maya-chen", note: "Approval granted after reviewing the diff and validation results." },
    ],
  },
  {
    id: "J-1037",
    findingKey: "sf-018",
    state: "published",
    baseCommitSha: "77aa88bb99cc00dd11ee22ff33aa44bb55cc66dd",
    createdMin: 4320,
    updatedMin: 540,
    action: "dependency-bump",
    rationale:
      "Update the Golang build image from 1.23.1 to 1.23.4 to pick up the net/url parsing fix. Digest pinned by the runner release process.",
    targetPaths: ["Dockerfile"],
    generator: "deterministic:base-image-bump",
    metadata: { image: "golang", fromVersion: "1.23.1-alpine", toVersion: "1.23.4-alpine" },
    patchFiles: [
      {
        path: "Dockerfile",
        content: "FROM golang:1.23.4-alpine AS build\nWORKDIR /src\nCOPY . .\nRUN go build -o /out/runner ./cmd/runner",
        diff: `@@ -1,3 +1,3 @@
-FROM golang:1.23.1-alpine AS build
+FROM golang:1.23.4-alpine AS build
 WORKDIR /src
 COPY . .`,
      },
    ],
    checks: standardChecks({
      filesCount: 1,
      additions: 1,
      deletions: 1,
      paths: ["Dockerfile"],
      dependencyDetail: "go1.23.4 satisfies fixedVersion 1.23.4 for GHSA-2x4m-7v8p-9q3r",
      staticDetail: "gofmt and go vet clean",
      sandbox: { passed: true, detail: "docker build + go test ./... · exit 0" },
      review: { passed: true, detail: "Independent review passed: base image matches the fixed toolchain version." },
    }),
    validationRanAtMin: 1700,
    review: { passed: true, ranAtMin: 1690, reviewer: "forgeiq-independent-review", findings: [] },
    approval: {
      approvedBy: "lena-ortiz",
      approvedAtMin: 1500,
      note: "Checked image digest matches the 1.23.4 manifest before approving.",
    },
    publication: {
      branch: "forgeiq/fix-7c1e9a2b4d6f",
      commitSha: "d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0",
      pullRequestNumber: 34,
      pullRequestUrl: "https://github.com/khulnasoft-bot/sandbox-runner/pull/34",
      publishedMin: 1490,
      mergedMin: 540,
    },
    history: [
      { from: null, to: "planned", atMin: 4320, actor: "forgeiq-worker", note: "Planned base image bump for Dependabot alert 9." },
      { from: "planned", to: "patch-generated", atMin: 4300, actor: "deterministic:base-image-bump", note: "Rewrote Dockerfile build stage." },
      { from: "patch-generated", to: "validating", atMin: 1760, actor: "forgeiq-worker", note: "Running Docker build and Go tests in sandbox." },
      { from: "validating", to: "validated", atMin: 1700, actor: "forgeiq-worker", note: "All checks passed." },
      { from: "validated", to: "approved", atMin: 1500, actor: "lena-ortiz", note: "Approval granted." },
      { from: "approved", to: "published", atMin: 1490, actor: "lena-ortiz", note: "Draft fix PR #34 published; validation check run attached." },
    ],
  },
  {
    id: "J-1036",
    findingKey: "sf-008",
    state: "published",
    baseCommitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    createdMin: 1800,
    updatedMin: 540,
    action: "dependency-bump",
    rationale:
      "Bump json5 from 2.2.2 to 2.2.4. Patch-level upgrade in a dev dependency that satisfies GHSA-9c47-m6qq-7p4h without changing major version.",
    targetPaths: ["packages/benchmarks/package.json"],
    metadata: { dependencyName: "json5", fromVersion: "2.2.2", toVersion: "2.2.4", manifest: "packages/benchmarks/package.json" },
    patchFiles: [
      {
        path: "packages/benchmarks/package.json",
        content: BENCH_PACKAGE_JSON_BEFORE.replace('"json5": "2.2.2"', '"json5": "2.2.4"'),
        diff: `@@ -6,7 +6,7 @@
   "type": "module",
   "devDependencies": {
     "esbuild": "0.19.11",
-    "json5": "2.2.2",
+    "json5": "2.2.4",
     "typescript": "^5.8.3"
   },`,
      },
    ],
    checks: standardChecks({
      filesCount: 1,
      additions: 1,
      deletions: 1,
      paths: ["packages/benchmarks/package.json"],
      manifestDetail: "package.json parsed · devDependencies: 3 · json5 2.2.4",
      dependencyDetail: "json5 is a declared devDependency of @forgeiq/benchmarks · major version 2 unchanged",
      staticDetail: "tsc -b (all workspaces) passed with no errors",
      sandbox: { passed: true, detail: "pnpm install --frozen-lockfile && pnpm --filter @forgeiq/benchmarks test · exit 0" },
      review: { passed: true, detail: "Independent review passed: gray-matter-free patch, version satisfies fixedVersion." },
    }),
    validationRanAtMin: 600,
    review: { passed: true, ranAtMin: 595, reviewer: "forgeiq-independent-review", findings: [] },
    approval: {
      approvedBy: "arjun-patel",
      approvedAtMin: 560,
      note: "Approved the 2.2.4 bump after confirming CI on the draft PR.",
    },
    publication: {
      branch: "forgeiq/fix-31a8c4e2f9b0",
      commitSha: "a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f70819",
      pullRequestNumber: 481,
      pullRequestUrl: "https://github.com/khulnasoft-bot/forgeiq/pull/481",
      publishedMin: 540,
    },
    history: [
      { from: null, to: "planned", atMin: 1800, actor: "forgeiq-worker", note: "Planned dependency bump for Dependabot alert 398." },
      { from: "planned", to: "patch-generated", atMin: 1770, actor: "deterministic:dependency-bump", note: "Rewrote packages/benchmarks/package.json." },
      { from: "patch-generated", to: "validating", atMin: 640, actor: "forgeiq-worker", note: "Started validation and sandbox tests." },
      { from: "validating", to: "validated", atMin: 600, actor: "forgeiq-worker", note: "All checks passed." },
      { from: "validated", to: "approved", atMin: 560, actor: "arjun-patel", note: "Approval granted." },
      { from: "approved", to: "published", atMin: 540, actor: "arjun-patel", note: "Draft fix PR #481 created; check run forgeiq/remediation-validation published." },
    ],
  },
  {
    id: "J-1035",
    findingKey: "sf-017",
    state: "validating",
    baseCommitSha: "77aa88bb99cc00dd11ee22ff33aa44bb55cc66dd",
    createdMin: 780,
    updatedMin: 30,
    action: "code-patch",
    rationale:
      "Resolve symlinks with filepath.EvalSymlinks and re-check workspace containment before reading collected artifacts, fixing the path traversal on the collect step.",
    targetPaths: ["internal/sandbox/collect.go"],
    generator: "ai:anthropic/claude-sonnet-4-5",
    patchFiles: [
      {
        path: "internal/sandbox/collect.go",
        content: COLLECT_GO_AFTER,
        diff: `@@ -88,8 +88,20 @@ func (e *Executor) collectPaths(workspace string, patterns []string) ([]Collected, error) {
+	root, err := filepath.EvalSymlinks(workspace)
+	if err != nil {
+		return nil, err
+	}
 		for _, match := range matches {
 			rel, err := filepath.Rel(workspace, match)
 			if err != nil || strings.HasPrefix(rel, "..") {
 				continue
 			}
+			resolved, err := filepath.EvalSymlinks(match)
+			if err != nil || !strings.HasPrefix(resolved, root+string(os.PathSeparator)) {
+				continue
+			}
-			data, err := os.ReadFile(match)
+			data, err := os.ReadFile(resolved)
 			if err != nil {
 				return nil, err
 			}`,
      },
    ],
    checks: [
      { name: "Patch is non-empty", passed: true, detail: "1 file, +11 −1 lines" },
      { name: "Changed paths are allowed", passed: true, detail: "Target paths: internal/sandbox/collect.go" },
      { name: "Patch size is within policy", passed: true, detail: "3.6 KB of 512 KB budget" },
      { name: "Static checks pass", passed: true, detail: "gofmt clean · go vet clean" },
    ],
    validationRanAtMin: 30,
    review: null,
    history: [
      { from: null, to: "planned", atMin: 780, actor: "forgeiq-worker", note: "Planned code patch for go/path-injection finding." },
      { from: "planned", to: "patch-generated", atMin: 765, actor: "ai:anthropic/claude-sonnet-4-5", note: "Generated patch for internal/sandbox/collect.go." },
      { from: "patch-generated", to: "validating", atMin: 35, actor: "forgeiq-worker", note: "Static checks finished. Sandbox execution queued — runner pool at capacity." },
    ],
  },
  {
    id: "J-1034",
    findingKey: "sf-011",
    state: "patch-generated",
    baseCommitSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    createdMin: 1200,
    updatedMin: 240,
    action: "code-patch",
    rationale:
      "Validate provider names against the configured allowlist and namespace retry keys by tenant so callers cannot create unbounded Redis keys.",
    targetPaths: ["crates/router/src/retry.rs"],
    generator: "ai:anthropic/claude-sonnet-4-5",
    patchFiles: [
      {
        path: "crates/router/src/retry.rs",
        content: RETRY_RS_AFTER,
        diff: `@@ -65,7 +65,9 @@ impl RetryController {
         self.attempts.fetch_add(1, Ordering::Relaxed);
-        let key = format!("retry:{}:{}", provider, self.request_id);
+        let provider = self.providers.resolve(provider).ok_or(RetryError::UnknownProvider)?;
+        let key = format!("retry:{}:{}:{}", tenant_id, provider.name(), self.request_id);
         self.redis.incr(&key).await?;
         Ok(permit)
     }`,
      },
    ],
    history: [
      { from: null, to: "planned", atMin: 1200, actor: "forgeiq-worker", note: "Planned code patch for semgrep Redis-key-injection finding." },
      { from: "planned", to: "patch-generated", atMin: 1185, actor: "ai:anthropic/claude-sonnet-4-5", note: "Generated patch for crates/router/src/retry.rs." },
    ],
  },
  {
    id: "J-1033",
    findingKey: "sf-010",
    state: "planned",
    baseCommitSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    createdMin: 1140,
    updatedMin: 1140,
    action: "dependency-bump",
    rationale:
      "Update rustls-webpki from 0.102.4 to 0.102.8 in Cargo.lock. Patch-level security fix for malformed CRL parsing; Cargo.lock regeneration is required before patch generation.",
    targetPaths: ["Cargo.lock"],
    metadata: { dependencyName: "rustls-webpki", fromVersion: "0.102.4", toVersion: "0.102.8" },
    history: [
      { from: null, to: "planned", atMin: 1140, actor: "forgeiq-worker", note: "Planned dependency bump for RUSTSEC-2026-0042. Waiting for Cargo.lock regeneration slot." },
    ],
  },
  {
    id: "J-1032",
    findingKey: "sf-015",
    state: "escalated",
    baseCommitSha: "5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e",
    createdMin: 1260,
    updatedMin: 1260,
    action: "escalate",
    rationale:
      "Malware finding with moderate confidence: policy never auto-patches malware findings. Suggested manual action: remove reqeusts from requirements.txt, confirm whether it was installed in a build environment, and rotate any credentials exposed there.",
    targetPaths: [],
    review: null,
    history: [
      { from: null, to: "planned", atMin: 1260, actor: "forgeiq-worker", note: "Planned handling for OSV malware finding MAL-2026-3901." },
      { from: "planned", to: "escalated", atMin: 1255, actor: "forgeiq-worker", note: "Escalated: malware findings are never auto-patched. Needs security owner review." },
    ],
  },
  {
    id: "J-1031",
    findingKey: "sf-002",
    state: "escalated",
    baseCommitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    createdMin: 1500,
    updatedMin: 1480,
    action: "escalate",
    rationale:
      "Confirmed malware record for event-stream-utils@4.0.1 (OSV MAL-2026-4417) with a credential-stealing install hook. Policy blocks retention of malicious dependencies: do not run installs, escalate for removal or replacement.",
    targetPaths: [],
    review: null,
    history: [
      { from: null, to: "planned", atMin: 1500, actor: "forgeiq-worker", note: "Planned handling for OSV malware finding MAL-2026-4417." },
      { from: "planned", to: "escalated", atMin: 1480, actor: "forgeiq-worker", note: "Escalated immediately: confirmed malicious dependency. Install scripts must not run in the sandbox." },
    ],
  },
  {
    id: "J-1030",
    findingKey: "sf-007",
    state: "rejected",
    baseCommitSha: "4f2a9c1d8e3b7a6051c9d0f2ab34cd56ef789012",
    createdMin: 2880,
    updatedMin: 1500,
    action: "code-patch",
    rationale:
      "Guard the optional rule lookup in the SARIF adapter and fall back to result.ruleId instead of using a non-null assertion.",
    targetPaths: ["packages/security/src/sarif.ts"],
    generator: "ai:openai/gpt-5",
    patchFiles: [
      {
        path: "packages/security/src/sarif.ts",
        content: `function resolveRule(result: SarifResult, rules: ReportingDescriptor[]) {
  const rule = result.ruleIndex !== undefined ? rules[result.ruleIndex] : undefined;
  const ruleId = rule?.id ?? result.ruleId ?? "unknown";
  return { rule, ruleId };
}`,
        diff: `@@ -58,7 +58,8 @@ function resolveRule(result: SarifResult, rules: ReportingDescriptor[]) {
-  const rule = rules[result.ruleIndex!];
+  const rule = result.ruleIndex !== undefined ? rules[result.ruleIndex] : undefined;
+  const ruleId = rule?.id ?? result.ruleId ?? "unknown";
   return { rule, ruleId: rule?.id ?? result.ruleId };
 }`,
      },
    ],
    checks: standardChecks({
      filesCount: 1,
      additions: 3,
      deletions: 1,
      paths: ["packages/security/src/sarif.ts"],
      staticDetail: "tsc -b (packages/security) passed with no errors",
      sandbox: { passed: true, detail: "node --test packages/security/dist/sarif.test.js · 18 passing" },
      review: { passed: true, detail: "Independent review passed at the time of validation." },
    }),
    validationRanAtMin: 1520,
    review: { passed: true, ranAtMin: 1515, reviewer: "forgeiq-independent-review", findings: [] },
    approval: {
      rejectedBy: "forgeiq-publish",
      rejectedAtMin: 1500,
      note: "Stale patch: base commit 4f2a9c1 is no longer the head of main (now 9b1e4d7). Re-run remediation before publishing.",
    },
    stale: true,
    history: [
      { from: null, to: "planned", atMin: 2880, actor: "forgeiq-worker", note: "Planned code patch for eslint non-null-assertion finding." },
      { from: "planned", to: "patch-generated", atMin: 2860, actor: "ai:openai/gpt-5", note: "Generated patch for packages/security/src/sarif.ts." },
      { from: "patch-generated", to: "validating", atMin: 1550, actor: "forgeiq-worker", note: "Started validation and sandbox tests." },
      { from: "validating", to: "validated", atMin: 1520, actor: "forgeiq-worker", note: "All checks passed." },
      { from: "validated", to: "rejected", atMin: 1500, actor: "forgeiq-publish", note: "Rejected at publish: patch base 4f2a9c1 is stale; main advanced to 9b1e4d7." },
    ],
  },
  {
    id: "J-1029",
    findingKey: "sf-012",
    state: "failed",
    baseCommitSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    createdMin: 1560,
    updatedMin: 1320,
    action: "code-patch",
    rationale:
      "Replace direct slice indexing with bounds-checked access and return InvalidChunk for unknown tool-call indexes, removing the reachable panic.",
    targetPaths: ["crates/providers/src/openai_compat.rs"],
    generator: "ai:anthropic/claude-sonnet-4-5",
    patchFiles: [
      {
        path: "crates/providers/src/openai_compat.rs",
        content: TOOL_STREAM_RS_AFTER,
        diff: `@@ -114,7 +114,10 @@ pub async fn stream_tool_calls(
-            let slot = &mut accumulated[call.index];
+            let slot = accumulated.get_mut(call.index as usize).ok_or_else(|| {
+                ProviderError::InvalidChunk(format!("tool call index {} out of range", call.index))
+            })?;
             slot.name.push_str(&call.function.name);
             slot.arguments.push_str(&call.function.arguments);`,
      },
    ],
    checks: [
      { name: "Patch is non-empty", passed: true, detail: "1 file, +4 −1 lines" },
      { name: "Changed paths are allowed", passed: true, detail: "Target paths: crates/providers/src/openai_compat.rs" },
      { name: "Patch size is within policy", passed: true, detail: "2.9 KB of 512 KB budget" },
      { name: "Static checks pass", passed: true, detail: "cargo fmt --check · cargo clippy -p gateway-providers clean" },
      {
        name: "Sandbox execution passes",
        passed: false,
        detail: "cargo test -p gateway-providers failed: streaming::rejects_unknown_tool_index expected a panic and now fails",
      },
      { name: "Independent review passes", passed: false, detail: "Not run — validation failed before independent review." },
      { name: "Patch base matches head commit", passed: true, detail: "Patch base SHA matches the target branch head." },
    ],
    validationRanAtMin: 1325,
    review: null,
    attempts: 2,
    history: [
      { from: null, to: "planned", atMin: 1560, actor: "forgeiq-worker", note: "Planned code patch for code-scanning alert 91." },
      { from: "planned", to: "patch-generated", atMin: 1548, actor: "ai:anthropic/claude-sonnet-4-5", note: "Generated patch for crates/providers/src/openai_compat.rs." },
      { from: "patch-generated", to: "validating", atMin: 1340, actor: "forgeiq-worker", note: "Attempt 2 of 3: started sandbox validation." },
      { from: "validating", to: "failed", atMin: 1320, actor: "forgeiq-worker", note: "Sandbox tests failed (existing test asserts the old panic behaviour). Will retry on the next sweep." },
    ],
  },
  {
    id: "J-1028",
    findingKey: "sf-016",
    state: "published",
    baseCommitSha: "9b1e4d7c2a8f6053b1c2d3e4f5a6b7c8d9e0f1a2",
    createdMin: 7200,
    updatedMin: 4320,
    action: "dependency-bump",
    rationale:
      "Bump braces from 3.0.2 to 3.0.3 to fix GHSA-grv7-fg5c-xmjg (ReDoS in expand). Patch-level dependency update used by the repository indexer.",
    targetPaths: ["packages/repository-intel/package.json"],
    metadata: { dependencyName: "braces", fromVersion: "3.0.2", toVersion: "3.0.3", manifest: "packages/repository-intel/package.json" },
    patchFiles: [
      {
        path: "packages/repository-intel/package.json",
        content: `{
  "name": "@forgeiq/repository-intel",
  "version": "0.2.4",
  "private": true,
  "type": "module",
  "dependencies": {
    "@forgeiq/contracts": "workspace:*",
    "braces": "3.0.3"
  }
}`,
        diff: `@@ -7,7 +7,7 @@
   "dependencies": {
     "@forgeiq/contracts": "workspace:*",
-    "braces": "3.0.2"
+    "braces": "3.0.3"
   }`,
      },
    ],
    checks: standardChecks({
      filesCount: 1,
      additions: 1,
      deletions: 1,
      paths: ["packages/repository-intel/package.json"],
      manifestDetail: "package.json parsed · dependencies: 2 · braces 3.0.3",
      dependencyDetail: "braces is a declared dependency of @forgeiq/repository-intel · major version 3 unchanged",
      staticDetail: "tsc -b (all workspaces) passed with no errors",
      sandbox: { passed: true, detail: "pnpm install --frozen-lockfile && pnpm --filter @forgeiq/repository-intel test · exit 0" },
      review: { passed: true, detail: "Independent review passed: patch-level bump satisfies fixedVersion." },
    }),
    validationRanAtMin: 7060,
    review: { passed: true, ranAtMin: 7050, reviewer: "forgeiq-independent-review", findings: [] },
    approval: { approvedBy: "maya-chen", approvedAtMin: 6960, note: "Approved the patch-level bump." },
    publication: {
      branch: "forgeiq/fix-58c2d9e1a4b7",
      commitSha: "7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b",
      pullRequestNumber: 477,
      pullRequestUrl: "https://github.com/khulnasoft-bot/forgeiq/pull/477",
      publishedMin: 6950,
      mergedMin: 4320,
    },
    history: [
      { from: null, to: "planned", atMin: 7200, actor: "forgeiq-worker", note: "Planned dependency bump for Dependabot alert 371." },
      { from: "planned", to: "patch-generated", atMin: 7180, actor: "deterministic:dependency-bump", note: "Rewrote packages/repository-intel/package.json." },
      { from: "patch-generated", to: "validating", atMin: 7090, actor: "forgeiq-worker", note: "Running static validation and sandbox tests." },
      { from: "validating", to: "validated", atMin: 7060, actor: "forgeiq-worker", note: "All checks passed." },
      { from: "validated", to: "approved", atMin: 6960, actor: "maya-chen", note: "Approval granted." },
      { from: "approved", to: "published", atMin: 6950, actor: "maya-chen", note: "Draft fix PR #477 created." },
    ],
  },
];

export const remediationJobs: RemediationJobRecord[] = seeds
  .map(buildJob)
  .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

export function findRemediationJob(id: string): RemediationJobRecord | undefined {
  return remediationJobs.find((job) => job.id === id);
}

export const PENDING_REMEDIATION_STATES: RemediationState[] = [
  "planned",
  "patch-generated",
  "validating",
  "validated",
  "approved",
];

export const REMEDIATION_TERMINAL_STATES: RemediationState[] = [
  "published",
  "failed",
  "rejected",
  "escalated",
];

export const remediationFingerprintPrefix = (fingerprint: string) => shortSha(fingerprint);
