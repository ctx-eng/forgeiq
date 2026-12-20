export { scanRepository } from "./scanner.js";
export type { ScanRepositoryOptions } from "./scanner.js";
export { createRepositoryContextReport, renderMarkdownReport } from "./report.js";
export {
  resolveRelativeImport,
  resolveModuleImport,
  isPotentialLocalImport,
  createDependencyGraph
} from "./module-resolution.js";
export { discoverProjectConfiguration } from "./project-config.js";
export { getIndexCachePath } from "./index-cache.js";
export { findRelatedTests } from "./test-mapper.js";
export {
  LanguageAdapterRegistry,
  defaultLanguageAdapters,
  defaultLanguageAdapterRegistry,
  pythonAdapter,
  rustAdapter,
  typescriptAdapter
} from "./languages/index.js";
export type { LanguageAdapter, LanguageIndexInput, LanguageResolutionContext } from "./languages/index.js";
export {
  evaluateArchitecturePolicies,
  globMatch,
  parseArchitecturePolicyDocument,
  readArchitecturePolicyDocument
} from "./policies/index.js";
export type { FindingsStore, StoredFinding, FindingStatus } from "./findings-store.js";
export { JsonlFindingsStore } from "./findings-store.js";
