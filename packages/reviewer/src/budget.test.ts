import test from "node:test";
import assert from "node:assert/strict";
import { resolveReviewBudget, selectModelContexts, DEFAULT_REVIEW_BUDGET } from "./budget.js";
import type { ChangedSourceContext } from "./types.js";

function context(path: string, sourceLength: number, changedLines = 1, related = 0): ChangedSourceContext {
  return {
    path,
    status: "modified",
    additions: changedLines,
    deletions: 0,
    changedRanges: [{ start: 1, end: changedLines }],
    symbols: [],
    imports: [],
    resolvedImports: [],
    importedBy: [],
    relatedTests: [],
    excerpts: [],
    source: "x".repeat(sourceLength),
    ...(related > 0
      ? {
          relatedContext: Array.from({ length: related }, (_, index) => ({
            path: `${path}.rel${index}`,
            role: "test" as const,
            source: "y".repeat(1_000)
          }))
        }
      : {})
  };
}

test("resolveReviewBudget applies defaults and clamps invalid values", () => {
  assert.deepEqual(resolveReviewBudget(undefined), DEFAULT_REVIEW_BUDGET);
  const resolved = resolveReviewBudget({ maxChangedFiles: 0, maxRelatedContextFiles: Number.NaN, maxInputCharacters: -5 });
  assert.equal(resolved.maxChangedFiles, 1);
  assert.equal(resolved.maxRelatedContextFiles, DEFAULT_REVIEW_BUDGET.maxRelatedContextFiles);
  assert.equal(resolved.maxInputCharacters, 1);
});

test("selectModelContexts caps changed files deterministically by changed-hunk size", () => {
  const contexts = [
    context("src/small.ts", 100, 1),
    context("src/large.ts", 100, 50),
    context("src/mid.ts", 100, 10)
  ];
  const budget = { maxChangedFiles: 2, maxRelatedContextFiles: 40, maxInputCharacters: 1_000_000 };
  const first = selectModelContexts(contexts, budget);
  const second = selectModelContexts([...contexts].reverse(), budget);
  assert.deepEqual(first.contexts.map((entry) => entry.path), ["src/large.ts", "src/mid.ts"]);
  assert.deepEqual(second.contexts.map((entry) => entry.path), first.contexts.map((entry) => entry.path));
  assert.equal(first.filesExcluded, 1);
});

test("selectModelContexts enforces the aggregate input character budget", () => {
  const contexts = [context("src/a.ts", 20_000, 5), context("src/b.ts", 20_000, 5)];
  const selection = selectModelContexts(contexts, {
    maxChangedFiles: 10,
    maxRelatedContextFiles: 40,
    maxInputCharacters: 30_000 // minus overhead leaves ~22k, so the second file cannot fully fit
  });
  const totalCharacters = selection.contexts.reduce((total, entry) => total + entry.source.length, 0);
  assert.ok(totalCharacters <= 30_000 - 8_000);
  assert.ok(selection.filesExcluded + selection.filesTruncated > 0);
});

test("selectModelContexts caps related-context entries across the review", () => {
  const contexts = [context("src/a.ts", 100, 5, 3), context("src/b.ts", 100, 5, 3)];
  const selection = selectModelContexts(contexts, {
    maxChangedFiles: 10,
    maxRelatedContextFiles: 4,
    maxInputCharacters: 1_000_000
  });
  const entries = selection.contexts.flatMap((entry) => entry.relatedContext ?? []);
  assert.equal(entries.length, 4);
  assert.equal(selection.contextEntriesDropped, 2);
});
