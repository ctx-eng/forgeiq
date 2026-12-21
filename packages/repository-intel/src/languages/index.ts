import { LanguageAdapterRegistry, type LanguageAdapter } from "./adapter.js";
import { goAdapter } from "./go.js";
import { pythonAdapter } from "./python.js";
import { rustAdapter } from "./rust.js";
import { typescriptAdapter } from "./typescript.js";

export { LanguageAdapterRegistry } from "./adapter.js";
export type { LanguageAdapter, LanguageIndexInput, LanguageResolutionContext } from "./adapter.js";
export { goAdapter } from "./go.js";
export { pythonAdapter } from "./python.js";
export { rustAdapter } from "./rust.js";
export { typescriptAdapter } from "./typescript.js";

/** Adapters enabled by default, in registration order. */
export function defaultLanguageAdapters(): LanguageAdapter[] {
  return [typescriptAdapter, pythonAdapter, rustAdapter, goAdapter];
}

export function defaultLanguageAdapterRegistry(): LanguageAdapterRegistry {
  return new LanguageAdapterRegistry(defaultLanguageAdapters());
}
