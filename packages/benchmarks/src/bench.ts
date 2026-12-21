import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import {
  computeSecurityFindingFingerprint,
  InMemorySecurityFindingsStore,
  parseSarifFindings,
  type SecurityFinding
} from "@forgeiq/security";
import {
  deterministicDependencyBumpGenerator,
  InMemoryRemediationJobStore,
  planRemediation,
  runRemediationPipeline,
  runRemediationSweep,
  validatePatch,
  type GeneratedPatch,
  type RemediationPlan
} from "@forgeiq/remediation";

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

interface BenchResult {
  name: string;
  iterations: number;
  totalMs: number;
  opsPerSec: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index]!;
}

async function bench(
  name: string,
  iterations: number,
  warmup: number,
  fn: (iteration: number) => Promise<void> | void
): Promise<BenchResult> {
  for (let i = 0; i < warmup; i += 1) await fn(i);
  const samples: number[] = [];
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) {
    const t0 = performance.now();
    await fn(i);
    samples.push(performance.now() - t0);
  }
  const totalMs = performance.now() - start;
  samples.sort((a, b) => a - b);
  const meanMs = samples.reduce((a, b) => a + b, 0) / samples.length;
  return {
    name,
    iterations,
    totalMs,
    opsPerSec: (iterations / totalMs) * 1000,
    meanMs,
    p50Ms: percentile(samples, 50),
    p95Ms: percentile(samples, 95),
    p99Ms: percentile(samples, 99)
  };
}

// ---------------------------------------------------------------------------
// Synthetic fixtures
// ---------------------------------------------------------------------------

const REPOSITORY = "acme/widgets";
const NOW = "2025-01-01T00:00:00.000Z";

function dependencyFinding(index: number): SecurityFinding {
  const fingerprint = computeSecurityFindingFingerprint({
    repository: REPOSITORY,
    provider: "github:dependabot",
    alertId: `dep-alert-${index}`
  });
  return {
    id: `finding-${index}`,
    fingerprint,
    repository: REPOSITORY,
    commitSha: "a".repeat(40),
    category: "dependency",
    source: { provider: "github:dependabot", alertId: `dep-alert-${index}` },
    severity: "high",
    confidence: 0.9,
    title: `Vulnerable dependency pkg-${index % 25}`,
    description: "Synthetic benchmark finding.",
    evidence: {
      ruleId: `GHSA-bench-${index % 25}`,
      affectedVersion: "4.17.20",
      fixedVersion: "4.17.21",
      references: ["https://example.com/advisory"]
    },
    status: "open",
    payload: {
      dependency: {
        package: { name: `pkg-${index % 25}` },
        security_advisory: { severity: "high" }
      }
    },
    createdAt: NOW,
    updatedAt: NOW,
    lastSeenAt: NOW
  };
}

const PACKAGE_MANIFEST = JSON.stringify({
  name: "widgets",
  version: "1.0.0",
  dependencies: Object.fromEntries(
    Array.from({ length: 25 }, (_, i) => [`pkg-${i}`, "^1.0.0"])
  )
}, null, 2);

const WORKSPACE_FILES: Record<string, string> = {
  "package.json": PACKAGE_MANIFEST,
  "apps/web/package.json": PACKAGE_MANIFEST,
  "packages/core/package.json": PACKAGE_MANIFEST
};

function sarifDocument(resultCount: number): unknown {
  return {
    version: "2.1.0",
    runs: [{
      tool: {
        driver: {
          name: "bench-scanner",
          version: "1.0.0",
          rules: Array.from({ length: 20 }, (_, i) => ({
            id: `RULE-${i}`,
            name: `Rule ${i}`,
            properties: { "security-severity": "7.5" }
          }))
        }
      },
      results: Array.from({ length: resultCount }, (_, i) => ({
        ruleId: `RULE-${i % 20}`,
        level: "error",
        message: { text: `Synthetic finding ${i}` },
        locations: [{
          physicalLocation: {
            artifactLocation: { uri: `src/file-${i % 50}.ts` },
            region: { startLine: (i % 200) + 1 }
          }
        }]
      }))
    }]
  };
}

// ---------------------------------------------------------------------------
// Suites
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const results: BenchResult[] = [];

  // --- Security ingestion -------------------------------------------------

  results.push(await bench("security/fingerprint", 20_000, 500, (i) => {
    computeSecurityFindingFingerprint({
      repository: REPOSITORY,
      provider: "github:dependabot",
      alertId: `alert-${i % 1000}`
    });
  }));

  const sarif = sarifDocument(200);
  results.push(await bench("security/sarif-parse(200 results)", 300, 10, () => {
    parseSarifFindings(sarif, REPOSITORY);
  }));

  const store = new InMemorySecurityFindingsStore();
  results.push(await bench("security/store-upsert", 5_000, 100, async (i) => {
    await store.upsert(dependencyFinding(i % 500));
  }));
  await store.close?.();

  // --- Remediation planning / patching ------------------------------------

  const findings = Array.from({ length: 100 }, (_, i) => dependencyFinding(i));
  results.push(await bench("remediation/plan", 50_000, 1_000, (i) => {
    planRemediation(findings[i % findings.length]!);
  }));

  const plan: RemediationPlan = {
    findingFingerprint: findings[0]!.fingerprint,
    action: "dependency-bump",
    rationale: "benchmark",
    targetPaths: ["package.json"],
    requiresApproval: true
  };
  results.push(await bench("remediation/dependency-patch", 10_000, 200, async (i) => {
    await deterministicDependencyBumpGenerator.generate({
      plan,
      finding: findings[i % findings.length]!,
      files: WORKSPACE_FILES,
      baseCommitSha: null
    });
  }));

  // Generate one real patch once, then benchmark validation on it.
  const patch: GeneratedPatch = await deterministicDependencyBumpGenerator.generate({
    plan,
    finding: dependencyFinding(0),
    files: WORKSPACE_FILES,
    baseCommitSha: null
  });
  results.push(await bench("remediation/validate-patch", 20_000, 500, () => {
    validatePatch(patch, { baseFiles: WORKSPACE_FILES });
  }));

  // --- Full static pipeline -------------------------------------------------

  results.push(await bench("remediation/pipeline(static)", 2_000, 50, async (i) => {
    await runRemediationPipeline(findings[i % findings.length]!, {
      repository: REPOSITORY,
      files: WORKSPACE_FILES,
      validation: { baseFiles: WORKSPACE_FILES },
      headCommitSha: null
    });
  }));

  // --- End-to-end sweep over a temp checkout --------------------------------

  const checkout = await mkdtemp(path.join(tmpdir(), "forgeiq-bench-"));
  try {
    await mkdir(path.join(checkout, "apps", "web"), { recursive: true });
    await mkdir(path.join(checkout, "packages", "core"), { recursive: true });
    await writeFile(path.join(checkout, "package.json"), PACKAGE_MANIFEST);
    await writeFile(path.join(checkout, "apps", "web", "package.json"), PACKAGE_MANIFEST);
    await writeFile(path.join(checkout, "packages", "core", "package.json"), PACKAGE_MANIFEST);

    const sweepFindings = Array.from({ length: 25 }, (_, i) => dependencyFinding(i));
    results.push(await bench("remediation/sweep(25 findings)", 30, 2, async () => {
      const findingsStore = new InMemorySecurityFindingsStore();
      const jobStore = new InMemoryRemediationJobStore();
      for (const finding of sweepFindings) {
        await findingsStore.upsert(finding);
      }
      await runRemediationSweep({
        repository: REPOSITORY,
        checkoutDir: checkout,
        findingsStore,
        jobStore,
        pipeline: { headCommitSha: null }
      });
      await findingsStore.close?.();
      await jobStore.close?.();
    }));
  } finally {
    await rm(checkout, { recursive: true, force: true });
  }

  // --- Report ---------------------------------------------------------------

  console.log("# ForgeIQ benchmarks\n");
  console.log("| Suite | Iterations | ops/sec | mean ms | p50 ms | p95 ms | p99 ms |");
  console.log("|---|---|---|---|---|---|---|");
  for (const r of results) {
    console.log(
      `| ${r.name} | ${r.iterations} | ${r.opsPerSec.toFixed(0)} | ${r.meanMs.toFixed(3)} | ${r.p50Ms.toFixed(3)} | ${r.p95Ms.toFixed(3)} | ${r.p99Ms.toFixed(3)} |`
    );
  }
  console.log("");
  console.log(JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, results }, null, 2));
}

await main();
