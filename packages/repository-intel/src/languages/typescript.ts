import { indexSourceFile } from "../ast-indexer.js";
import type { LanguageAdapter } from "./adapter.js";

/** TypeScript/JavaScript adapter backed by the TypeScript Compiler API. */
export const typescriptAdapter: LanguageAdapter = {
  id: "typescript",
  extensions: [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"],
  index: ({ file, content, contentHash }) => indexSourceFile(file, content, contentHash)
};
