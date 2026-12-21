import path from "node:path";
import type { IndexedSourceFile, SourceSymbol, SymbolKind } from "@forgeiq/contracts";
import { isTestPath } from "../walk.js";
import type { LanguageAdapter, LanguageResolutionContext } from "./adapter.js";

const USE_START = /^\s*(?:pub(?:\s*\([^)]*\))?\s+)?use\s+/;
const USE_END = /;/;
const MOD_DECLARATION = /^\s*(?:pub(?:\s*\([^)]*\))?\s+)?mod\s+([A-Za-z_]\w*)\s*;/;
const ITEM_PATTERN = /^\s*((?:pub(?:\s*\([^)]*\))?\s+)?)((?:(?:async|unsafe|const|default|extern)\s+)*)((?:fn|struct|enum|trait|union|type|const|static))\s+([A-Za-z_]\w*)/;
const ITEM_KINDS: Record<string, SymbolKind> = {
  fn: "function",
  struct: "class",
  union: "class",
  enum: "enum",
  trait: "interface",
  type: "type",
  const: "variable",
  static: "variable"
};

function itemKind(keyword: string, indent: number): SymbolKind {
  if (keyword === "fn") return indent === 0 ? "function" : "method";
  return ITEM_KINDS[keyword] ?? "variable";
}

/** Reduces a `use` statement body to its module path, dropping imports and aliases. */
function moduleSpecifier(raw: string): string | null {
  let specifier = raw.trim();
  if (!specifier) return null;
  const groupIndex = specifier.indexOf("::{");
  if (groupIndex !== -1) specifier = specifier.slice(0, groupIndex);
  const aliasIndex = specifier.search(/\s+as\s+/);
  if (aliasIndex !== -1) specifier = specifier.slice(0, aliasIndex);
  specifier = specifier.trim().replace(/^::/, "");
  return /^[A-Za-z_]\w*(?:::[A-Za-z_]\w*)*$/.test(specifier) ? specifier : null;
}

function rustModuleCandidates(baseDir: string, segments: string[]): string[] {
  const relative = [...(baseDir ? [baseDir] : []), ...segments].join("/");
  const candidates = [`${relative}.rs`, `${relative}/mod.rs`];
  // The last segment may name an item inside the parent module's file rather
  // than a module of its own (e.g. `use crate::foo::Bar`).
  if (segments.length > 1) {
    const parent = segments.slice(0, -1).join("/");
    const parentPath = [...(baseDir ? [baseDir] : []), parent].join("/");
    candidates.push(`${parentPath}.rs`, `${parentPath}/mod.rs`);
  }
  return candidates;
}

function firstKnown(candidates: string[], knownFiles: ReadonlySet<string>): string | null {
  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) return candidate;
  }
  return null;
}

/**
 * Best-effort Rust adapter. Parsing is line-oriented and conservative: it
 * records `use`/`mod` declarations and item signatures it can prove from source
 * text, and resolves only unambiguous local module paths (`crate::`, `self::`,
 * `super::`, and `mod` declarations). External crates and stdlib modules stay
 * unresolved.
 */
export const rustAdapter: LanguageAdapter = {
  id: "rust",
  extensions: [".rs"],

  async index({ file, content, contentHash }): Promise<IndexedSourceFile> {
    if (content.includes("\0")) {
      return {
        path: file.relativePath,
        language: "unknown",
        bytes: file.bytes,
        contentHash,
        lineCount: 0,
        isTestFile: isTestPath(file.relativePath),
        packageName: null,
        imports: [],
        exports: [],
        symbols: [],
        resolvedImports: [],
        unresolvedLocalImports: []
      };
    }

    const imports = new Set<string>();
    const exports = new Set<string>();
    const symbols: SourceSymbol[] = [];
    const lines = content.split(/\r?\n/);
    let pendingUse: string | null = null;
    lines.forEach((line, index) => {
      const lineNumber = index + 1;
      const indent = line.length - line.trimStart().length;

      // `use` statements may span multiple lines until the terminating `;`.
      if (pendingUse !== null) {
        pendingUse += ` ${line.trim()}`;
        if (USE_END.test(line)) {
          const specifier = moduleSpecifier(pendingUse.replace(USE_END, ""));
          if (specifier) imports.add(specifier);
          pendingUse = null;
        }
        return;
      }
      const useMatch = USE_START.exec(line);
      if (useMatch) {
        const rest = line.slice(useMatch[0].length);
        if (USE_END.test(rest)) {
          const specifier = moduleSpecifier(rest.replace(USE_END, ""));
          if (specifier) imports.add(specifier);
        } else {
          pendingUse = rest;
        }
        return;
      }

      const modMatch = MOD_DECLARATION.exec(line);
      if (modMatch?.[1]) {
        imports.add(`self::${modMatch[1]}`);
      }

      const itemMatch = ITEM_PATTERN.exec(line);
      if (itemMatch) {
        const name = itemMatch[4] ?? "";
        const keyword = itemMatch[3] ?? "";
        const exported = itemMatch[1] !== undefined && itemMatch[1].trim().length > 0;
        const isAsync = /\basync\b/.test(itemMatch[2] ?? "");
        symbols.push({
          name,
          kind: itemKind(keyword, indent),
          line: lineNumber,
          endLine: lineNumber,
          exported,
          async: keyword === "fn" && isAsync
        });
        if (exported) exports.add(name);
      }
    });

    return {
      path: file.relativePath,
      language: "rust",
      bytes: file.bytes,
      contentHash,
      lineCount: lines.length,
      isTestFile: isTestPath(file.relativePath),
      packageName: null,
      imports: [...imports].sort(),
      exports: [...exports].sort(),
      symbols,
      resolvedImports: [],
      unresolvedLocalImports: []
    };
  },

  resolveLocalImport(fromPath: string, specifier: string, context: LanguageResolutionContext): string | null {
    const segments = specifier.split("::");
    const head = segments[0] ?? "";
    let baseDirs: string[] = [];
    let moduleSegments: string[];

    const importerDir = (() => {
      const dir = path.posix.dirname(fromPath);
      return dir === "." ? "" : dir;
    })();

    if (head === "crate") {
      // `crate::` resolves from the crate root, conventionally the `src/`
      // directory containing the crate's entry point. Try the nearest `src/`
      // ancestor of the importer first, then the repository root.
      const srcBase = fromPath.startsWith("src/")
        ? "src"
        : fromPath.includes("/src/")
          ? fromPath.slice(0, fromPath.indexOf("/src/") + "/src".length)
          : "";
      baseDirs = srcBase === "" ? [""] : [srcBase, ""];
      moduleSegments = segments.slice(1);
    } else if (head === "self") {
      // `self::` names a child module of the current module. For `foo.rs` style
      // files children live in `foo/`; for `mod.rs` they live alongside it.
      const stem = path.posix.basename(fromPath, ".rs");
      const stemDir = stem === "mod" || importerDir === "" ? importerDir : `${importerDir}/${stem}`;
      baseDirs = stemDir === importerDir ? [importerDir] : [stemDir, importerDir];
      moduleSegments = segments.slice(1);
    } else if (head === "super") {
      // Each `super` ascends one module level. Approximate the parent module's
      // directory by walking up from the importer's directory.
      let ascents = 0;
      let index = 0;
      while (segments[index] === "super") {
        ascents += 1;
        index += 1;
      }
      let dir = importerDir;
      for (let level = 1; level < ascents && dir !== ""; level += 1) {
        const parent = path.posix.dirname(dir);
        dir = parent === "." ? "" : parent;
      }
      baseDirs = [dir];
      moduleSegments = segments.slice(index);
    } else {
      // Plain paths (external crates) and leading `::` paths never resolve locally.
      return null;
    }

    if (moduleSegments.length === 0 || moduleSegments.some((segment) => !/^[A-Za-z_]\w*$/.test(segment))) {
      return null;
    }
    for (const baseDir of baseDirs) {
      const resolved = firstKnown(rustModuleCandidates(baseDir, moduleSegments), context.knownFiles);
      if (resolved) return resolved;
    }
    return null;
  }
};
