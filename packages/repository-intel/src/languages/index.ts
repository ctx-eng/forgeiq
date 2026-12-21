import { LanguageAdapterRegistry, type LanguageAdapter } from "./adapter.js";
import { pythonAdapter } from "./python.js";
import { typescriptAdapter } from "./typescript.js";

export { LanguageAdapterRegistry } from "./adapter.js";
export type { LanguageAdapter, LanguageIndexInput, LanguageResolutionContext } from "./adapter.js";
export { pythonAdapter } from "./python.js";
export { typescriptAdapter } from "./typescript.js";

/** Adapters enabled by default, in registration order. */
export function defaultLanguageAdapters(): LanguageAdapter[] {
  return [typescriptAdapter, pythonAdapter];
}

export function defaultLanguageAdapterRegistry(): LanguageAdapterRegistry {
  return new LanguageAdapterRegistry(defaultLanguageAdapters());
}
