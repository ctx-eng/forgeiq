import path from "node:path";
import type { IndexedSourceFile, RepositoryLanguageCoverage } from "@forgeiq/contracts";
import type { LanguageAdapterRegistry } from "./languages/adapter.js";
import { RECOGNIZED_SOURCE_EXTENSIONS, type WalkedFile } from "./walk.js";

/** Extensions the coverage walk collects: adapter-claimed plus recognized sources. */
export function coverageWalkExtensions(registry: LanguageAdapterRegistry): Set<string> {
  return new Set([...registry.extensions(), ...RECOGNIZED_SOURCE_EXTENSIONS]);
}

function sortedCounts(counts: Map<string, number>): Record<string, number> {
  return Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Summarizes which walked source files were indexed (supported) versus merely
 * recognized (unsupported, no adapter). Unsupported files are counted by
 * extension so reports can name the languages that were not analyzed.
 */
export function buildLanguageCoverage(
  walkedFiles: readonly WalkedFile[],
  indexedFiles: readonly Pick<IndexedSourceFile, "path" | "language">[],
  oversizedSkipped: number,
  fileLimitReached: boolean
): RepositoryLanguageCoverage {
  const indexedPaths = new Set(indexedFiles.map((file) => file.path));
  const supported = new Map<string, number>();
  const unsupported = new Map<string, number>();

  for (const file of indexedFiles) {
    supported.set(file.language, (supported.get(file.language) ?? 0) + 1);
  }
  for (const file of walkedFiles) {
    if (indexedPaths.has(file.relativePath)) continue;
    const extension = path.posix.extname(file.relativePath).toLowerCase();
    if (!RECOGNIZED_SOURCE_EXTENSIONS.has(extension)) continue;
    unsupported.set(extension, (unsupported.get(extension) ?? 0) + 1);
  }

  return {
    supported: sortedCounts(supported),
    unsupported: sortedCounts(unsupported),
    oversizedSkipped,
    fileLimitReached
  };
}
