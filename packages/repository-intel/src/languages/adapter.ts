import path from "node:path";
import type { IndexedSourceFile } from "@forgeiq/contracts";
import type { WalkedFile } from "../walk.js";

export interface LanguageIndexInput {
  file: WalkedFile;
  content: string;
  contentHash: string;
}

export interface LanguageResolutionContext {
  root: string;
  knownFiles: ReadonlySet<string>;
}

/**
 * Contract every repository-language adapter must satisfy.
 *
 * An adapter owns file discovery (claimed extensions) and per-file parsing
 * (imports, exports, symbols and source locations). It may optionally resolve
 * language-specific local imports; workspace/package ownership and dependency
 * graph construction remain engine-level concerns shared by all adapters.
 * Adapters must tolerate syntax errors and never throw for unparseable input —
 * they return best-effort metadata instead.
 */
export interface LanguageAdapter {
  /** Stable adapter identifier, e.g. "typescript" or "python". */
  readonly id: string;
  /** Lowercase file extensions (with leading dot) this adapter claims. */
  readonly extensions: readonly string[];
  index(input: LanguageIndexInput): Promise<IndexedSourceFile>;
  resolveLocalImport?(
    fromPath: string,
    specifier: string,
    context: LanguageResolutionContext
  ): string | null;
}

/** Maps file extensions to the adapter that indexes them. */
export class LanguageAdapterRegistry {
  private readonly byExtension = new Map<string, LanguageAdapter>();

  constructor(private readonly adapters: readonly LanguageAdapter[]) {
    for (const adapter of adapters) {
      for (const extension of adapter.extensions) {
        const key = extension.toLowerCase();
        if (this.byExtension.has(key)) {
          throw new Error(`Duplicate language adapter claimed for extension ${key}.`);
        }
        this.byExtension.set(key, adapter);
      }
    }
  }

  list(): readonly LanguageAdapter[] {
    return this.adapters;
  }

  adapterForPath(relativePath: string): LanguageAdapter | null {
    return this.byExtension.get(path.extname(relativePath).toLowerCase()) ?? null;
  }

  extensions(): ReadonlySet<string> {
    return new Set(this.byExtension.keys());
  }
}
