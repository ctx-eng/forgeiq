import { readFileSync } from "node:fs";
import path from "node:path";
import type { IndexedSourceFile, SourceSymbol, SymbolKind } from "@forgeiq/contracts";
import { isTestPath } from "../walk.js";
import type { LanguageAdapter, LanguageResolutionContext } from "./adapter.js";

const PACKAGE_PATTERN = /^\s*package\s+([A-Za-z_]\w*)/;
const IMPORT_SINGLE = /^\s*import\s+(?:(?:[\w.]+|\.)\s+)?"([^"]+)"/;
const IMPORT_BLOCK_START = /^\s*import\s*\(/;
const IMPORT_SPEC = /^\s*(?:(?:[\w.]+|\.)\s+)?"([^"]+)"/;
const FUNC_PATTERN = /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/;
const TYPE_PATTERN = /^type\s+([A-Za-z_]\w*)\s*([A-Za-z_]\w*)?/;
const VAR_CONST_PATTERN = /^(var|const)\s+([A-Za-z_]\w*)/;
const BLOCK_OPEN = /^(type|var|const)\s*\(/;
const BLOCK_MEMBER = /^\s*([A-Za-z_]\w*)\s*([A-Za-z_]\w*)?/;
const BLOCK_CLOSE = /^\)/;
const GO_MOD_PATTERN = /^module\s+(\S+)/m;

const goModuleCache = new Map<string, string | null>();

function goModulePath(root: string): string | null {
  if (!root) return null;
  if (goModuleCache.has(root)) return goModuleCache.get(root) ?? null;
  let modulePath: string | null = null;
  try {
    modulePath = GO_MOD_PATTERN.exec(readFileSync(path.join(root, "go.mod"), "utf8"))?.[1] ?? null;
  } catch {
    modulePath = null;
  }
  goModuleCache.set(root, modulePath);
  return modulePath;
}

function isExported(name: string): boolean {
  return /^[A-Z]/.test(name);
}

function symbol(name: string, kind: SymbolKind, line: number, exported: boolean): SourceSymbol {
  return { name, kind, line, endLine: line, exported, async: false };
}

function typeMemberKind(keyword: string | undefined): SymbolKind {
  if (keyword === "interface") return "interface";
  if (keyword === "struct") return "class";
  return "type";
}

/** Picks a deterministic representative .go file inside a package directory. */
function packageFile(knownFiles: ReadonlySet<string>, dir: string): string | null {
  const matches: string[] = [];
  for (const file of knownFiles) {
    if (!file.endsWith(".go")) continue;
    if (dir === "") {
      if (!file.includes("/")) matches.push(file);
      continue;
    }
    const prefix = `${dir}/`;
    if (!file.startsWith(prefix)) continue;
    const rest = file.slice(prefix.length);
    if (rest.includes("/")) continue;
    matches.push(file);
  }
  if (matches.length === 0) return null;
  matches.sort();
  const nonTest = matches.find((file) => !file.endsWith("_test.go"));
  return nonTest ?? matches[0] ?? null;
}

function normalizeRelative(fromPath: string, specifier: string): string | null {
  const base = path.posix.dirname(fromPath);
  const resolved = path.posix.normalize(path.posix.join(base === "." ? "" : base, specifier));
  if (resolved === ".." || resolved.startsWith("../") || resolved.startsWith("/")) return null;
  return resolved === "." ? "" : resolved;
}

/**
 * Best-effort Go adapter. Import and symbol extraction is line-oriented and
 * conservative: it records `import` declarations it can prove from source text
 * and top-level declarations, and resolves only unambiguous local package paths
 * — relative `./`/`../` specifiers and module paths declared by the repository's
 * `go.mod`. Standard-library and third-party modules stay unresolved.
 */
export const goAdapter: LanguageAdapter = {
  id: "go",
  extensions: [".go"],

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
    let packageName: string | null = null;
    let inImportBlock = false;
    let blockKind: "type" | "var" | "const" | null = null;

    content.split(/\r?\n/).forEach((line, index) => {
      const lineNumber = index + 1;
      const trimmed = line.trim();

      if (packageName === null) {
        const packageMatch = PACKAGE_PATTERN.exec(line);
        if (packageMatch?.[1]) packageName = packageMatch[1];
      }

      if (inImportBlock) {
        if (trimmed.startsWith("//") || trimmed.startsWith("/*")) return;
        if (BLOCK_CLOSE.test(trimmed)) {
          inImportBlock = false;
          return;
        }
        const specMatch = IMPORT_SPEC.exec(line);
        if (specMatch?.[1]) imports.add(specMatch[1]);
        return;
      }
      if (IMPORT_BLOCK_START.test(line)) {
        inImportBlock = true;
        return;
      }
      const singleImport = IMPORT_SINGLE.exec(line);
      if (singleImport?.[1]) {
        imports.add(singleImport[1]);
        return;
      }

      if (blockKind !== null) {
        if (BLOCK_CLOSE.test(trimmed)) {
          blockKind = null;
          return;
        }
        const member = BLOCK_MEMBER.exec(line);
        if (member?.[1] && !/^\s*(\/\/|\/\*|\*)/.test(line)) {
          const name = member[1];
          const kind = blockKind === "type" ? typeMemberKind(member[2]) : "variable";
          symbols.push(symbol(name, kind, lineNumber, isExported(name)));
          if (isExported(name)) exports.add(name);
        }
        return;
      }

      const blockOpen = BLOCK_OPEN.exec(line);
      if (blockOpen?.[1] === "type" || blockOpen?.[1] === "var" || blockOpen?.[1] === "const") {
        blockKind = blockOpen[1] as "type" | "var" | "const";
        return;
      }

      const funcMatch = FUNC_PATTERN.exec(line);
      if (funcMatch?.[1]) {
        const name = funcMatch[1];
        const hasReceiver = /^func\s*\(/.test(line);
        symbols.push(symbol(name, hasReceiver ? "method" : "function", lineNumber, isExported(name)));
        if (isExported(name)) exports.add(name);
        return;
      }

      const typeMatch = TYPE_PATTERN.exec(line);
      if (typeMatch?.[1]) {
        const name = typeMatch[1];
        symbols.push(symbol(name, typeMemberKind(typeMatch[2]), lineNumber, isExported(name)));
        if (isExported(name)) exports.add(name);
        return;
      }

      const varConst = VAR_CONST_PATTERN.exec(line);
      if (varConst?.[2]) {
        const name = varConst[2];
        symbols.push(symbol(name, "variable", lineNumber, isExported(name)));
        if (isExported(name)) exports.add(name);
      }
    });

    return {
      path: file.relativePath,
      language: "go",
      bytes: file.bytes,
      contentHash,
      lineCount: content.split(/\r?\n/).length,
      isTestFile: isTestPath(file.relativePath),
      packageName,
      imports: [...imports].sort(),
      exports: [...exports].sort(),
      symbols,
      resolvedImports: [],
      unresolvedLocalImports: []
    };
  },

  resolveLocalImport(fromPath: string, specifier: string, context: LanguageResolutionContext): string | null {
    let dir: string | null = null;
    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      dir = normalizeRelative(fromPath, specifier);
    } else {
      const modulePath = goModulePath(context.root);
      if (modulePath !== null) {
        if (specifier === modulePath) dir = "";
        else if (specifier.startsWith(`${modulePath}/`)) dir = specifier.slice(modulePath.length + 1);
      }
    }
    if (dir === null || dir.includes("..")) return null;
    return packageFile(context.knownFiles, dir);
  }
};
