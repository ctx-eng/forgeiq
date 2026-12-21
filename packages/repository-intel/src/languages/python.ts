import path from "node:path";
import type { IndexedSourceFile, SourceSymbol } from "@forgeiq/contracts";
import { isTestPath } from "../walk.js";
import type { LanguageAdapter, LanguageResolutionContext } from "./adapter.js";

const FROM_IMPORT_PATTERN = /^\s*from\s+([.\w]*)\s+import\s+([^\n#]+)/;
const IMPORT_PATTERN = /^\s*import\s+([.\w]+(?:\s*,\s*[.\w]+)*)/;
const IMPORTED_NAME_PATTERN = /[A-Za-z_]\w*/;
const DEF_PATTERN = /^(\s*)(async\s+def|def|class)\s+([A-Za-z_]\w*)/;
const PYTHON_EXTENSIONS = [".py", ".pyi"] as const;

function importedNames(raw: string): string[] {
  return raw
    .replace(/[()]/g, " ")
    .split(",")
    .map((part) => IMPORTED_NAME_PATTERN.exec(part)?.[0])
    .filter((name): name is string => Boolean(name));
}

function moduleCandidates(baseDir: string, modulePath: string): string[] {
  const parts = modulePath.split(".").filter((part) => part.length > 0);
  if (parts.length === 0) {
    return baseDir
      ? [`${baseDir}/__init__.py`, `${baseDir}/__init__.pyi`]
      : ["__init__.py", "__init__.pyi"];
  }
  const relative = [...(baseDir ? [baseDir] : []), ...parts].join("/");
  return [`${relative}.py`, `${relative}.pyi`, `${relative}/__init__.py`, `${relative}/__init__.pyi`];
}

function firstKnown(candidates: string[], knownFiles: ReadonlySet<string>): string | null {
  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) return candidate;
  }
  return null;
}

/**
 * Best-effort Python adapter. Import and symbol extraction is line-oriented and
 * intentionally conservative: it records what it can prove from source text and
 * resolves only unambiguous local module paths.
 */
export const pythonAdapter: LanguageAdapter = {
  id: "python",
  extensions: PYTHON_EXTENSIONS,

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
    const symbols: SourceSymbol[] = [];
    const lines = content.split(/\r?\n/);
    lines.forEach((line, index) => {
      const lineNumber = index + 1;
      const fromMatch = FROM_IMPORT_PATTERN.exec(line);
      if (fromMatch) {
        const module = fromMatch[1] ?? "";
        if (module.length > 0) imports.add(module);
        // `from . import sibling` usually binds a submodule; record each name as
        // a candidate specifier alongside the package itself.
        if (/^\.+$/.test(module)) {
          for (const name of importedNames(fromMatch[2] ?? "")) imports.add(`${module}${name}`);
        }
      } else {
        const plainMatch = IMPORT_PATTERN.exec(line);
        if (plainMatch) {
          for (const part of (plainMatch[1] ?? "").split(",")) {
            const specifier = part.trim().split(/\s+/)[0];
            if (specifier) imports.add(specifier);
          }
        }
      }
      const defMatch = DEF_PATTERN.exec(line);
      if (defMatch) {
        const indent = defMatch[1]?.length ?? 0;
        const kindKeyword = defMatch[2] ?? "";
        symbols.push({
          name: defMatch[3] ?? "",
          kind: kindKeyword === "class" ? "class" : indent === 0 ? "function" : "method",
          line: lineNumber,
          endLine: lineNumber,
          exported: false,
          async: kindKeyword.startsWith("async")
        });
      }
    });

    return {
      path: file.relativePath,
      language: "python",
      bytes: file.bytes,
      contentHash,
      lineCount: lines.length,
      isTestFile: isTestPath(file.relativePath),
      packageName: null,
      imports: [...imports].filter((specifier) => specifier.length > 0).sort(),
      exports: [],
      symbols,
      resolvedImports: [],
      unresolvedLocalImports: []
    };
  },

  resolveLocalImport(fromPath: string, specifier: string, context: LanguageResolutionContext): string | null {
    const match = /^(\.*)([\w.]*)$/.exec(specifier);
    if (!match) return null;
    const dots = match[1] ?? "";
    const modulePath = match[2] ?? "";

    if (dots.length === 0) {
      // Absolute imports resolve against the repository root only; third-party
      // and standard-library modules simply find no candidate and stay external.
      return firstKnown(moduleCandidates("", modulePath), context.knownFiles);
    }

    // One leading dot means the importer's own package directory; each extra
    // dot ascends one package level.
    const ascents = dots.length - 1;
    let baseDir = path.posix.dirname(fromPath);
    for (let level = 0; level < ascents; level += 1) {
      baseDir = path.posix.dirname(baseDir);
    }
    if (baseDir === "." || baseDir === "/") baseDir = "";
    return firstKnown(moduleCandidates(baseDir, modulePath), context.knownFiles);
  }
};
