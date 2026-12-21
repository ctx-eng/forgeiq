import type { ChangedSourceContext, ReviewBudget } from "./types.js";

/** Matches the per-file source slice applied by buildReviewProviderInput. */
export const PER_FILE_SOURCE_CHARACTER_LIMIT = 30_000;
/** Matches the per-file related-context slice applied when contexts are collected. */
export const PER_FILE_RELATED_CONTEXT_CHARACTER_LIMIT = 8_000;
/** Fixed estimate for instructions/JSON envelope overhead in each provider request. */
export const PROVIDER_REQUEST_OVERHEAD_CHARACTERS = 8_000;
/** Files whose remaining budget would keep less source than this are excluded entirely. */
const MIN_INCLUDED_SOURCE_CHARACTERS = 500;

export interface ResolvedReviewBudget {
  /** Maximum number of changed files sent to the model per specialist request. */
  maxChangedFiles: number;
  /** Maximum number of related-context entries across the whole review. */
  maxRelatedContextFiles: number;
  /** Maximum aggregate characters of changed-file source plus related context per request. */
  maxInputCharacters: number;
}

export const DEFAULT_REVIEW_BUDGET: ResolvedReviewBudget = {
  maxChangedFiles: 20,
  maxRelatedContextFiles: 40,
  maxInputCharacters: 400_000
};

function positiveInteger(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.floor(value));
}

export function resolveReviewBudget(budget: ReviewBudget | undefined): ResolvedReviewBudget {
  return {
    maxChangedFiles: positiveInteger(budget?.maxChangedFiles, DEFAULT_REVIEW_BUDGET.maxChangedFiles),
    maxRelatedContextFiles: positiveInteger(budget?.maxRelatedContextFiles, DEFAULT_REVIEW_BUDGET.maxRelatedContextFiles),
    maxInputCharacters: positiveInteger(budget?.maxInputCharacters, DEFAULT_REVIEW_BUDGET.maxInputCharacters)
  };
}

export interface ModelContextSelection {
  contexts: ChangedSourceContext[];
  filesExcluded: number;
  filesTruncated: number;
  contextEntriesDropped: number;
}

function changedLineCount(context: ChangedSourceContext): number {
  return context.changedRanges.reduce((total, range) => total + Math.max(0, range.end - range.start + 1), 0);
}

function contextEntryCost(entry: { source: string }): number {
  return Math.min(entry.source.length, PER_FILE_RELATED_CONTEXT_CHARACTER_LIMIT);
}

/**
 * Selects a deterministic, budget-bounded subset of changed-file contexts for model requests.
 * Priority is changed-hunk size (most changed lines first) with a stable path tie-breaker.
 * The returned contexts may contain truncated source/context; callers must validate model
 * findings against the full, untruncated contexts.
 */
export function selectModelContexts(
  contexts: ChangedSourceContext[],
  budget: ResolvedReviewBudget = DEFAULT_REVIEW_BUDGET
): ModelContextSelection {
  const ordered = [...contexts].sort((a, b) =>
    changedLineCount(b) - changedLineCount(a) || a.path.localeCompare(b.path)
  );

  let remainingCharacters = Math.max(0, budget.maxInputCharacters - PROVIDER_REQUEST_OVERHEAD_CHARACTERS);
  let remainingContextEntries = budget.maxRelatedContextFiles;
  const selected: ChangedSourceContext[] = [];
  let filesExcluded = 0;
  let filesTruncated = 0;
  let contextEntriesDropped = 0;

  for (const context of ordered) {
    if (selected.length >= budget.maxChangedFiles || remainingCharacters <= 0) {
      filesExcluded += 1;
      continue;
    }

    const sourceLimit = Math.min(PER_FILE_SOURCE_CHARACTER_LIMIT, remainingCharacters);
    if (sourceLimit < MIN_INCLUDED_SOURCE_CHARACTERS && context.source.length > 0) {
      filesExcluded += 1;
      continue;
    }
    const source = context.source.slice(0, sourceLimit);
    const sourceTruncated = source.length < context.source.length;
    if (sourceTruncated) filesTruncated += 1;
    remainingCharacters -= source.length;

    const relatedContext: NonNullable<ChangedSourceContext["relatedContext"]> = [];
    for (const entry of context.relatedContext ?? []) {
      if (remainingContextEntries <= 0 || remainingCharacters <= 0) {
        contextEntriesDropped += 1;
        continue;
      }
      const entryLimit = Math.min(contextEntryCost(entry), remainingCharacters);
      if (entryLimit <= 0) {
        contextEntriesDropped += 1;
        continue;
      }
      const entrySource = entry.source.slice(0, entryLimit);
      relatedContext.push({ ...entry, source: entrySource });
      remainingCharacters -= entrySource.length;
      remainingContextEntries -= 1;
    }

    selected.push({
      ...context,
      source,
      ...(context.relatedContext ? { relatedContext } : {})
    });
  }

  selected.sort((a, b) => a.path.localeCompare(b.path));
  return { contexts: selected, filesExcluded, filesTruncated, contextEntriesDropped };
}
