import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanRepository } from "./scanner.js";
import { createRepositoryContextReport, renderMarkdownReport } from "./report.js";

test("indexes path aliases, workspace packages, exports and dependency edges", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "forgeiq-workspaces-"));
  const cacheDirectory = await mkdtemp(path.join(os.tmpdir(), "forgeiq-cache-"));
  try {
    await mkdir(path.join(root, "apps/web/src/lib"), { recursive: true });
    await mkdir(path.join(root, "packages/core/src"), { recursive: true });
    await mkdir(path.join(root, "packages/utils/src"), { recursive: true });
    await mkdir(path.join(root, "apps/web/tests"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-root",
      private: true,
      workspaces: ["apps/*", "packages/*"]
    }));
    await writeFile(path.join(root, "tsconfig.base.json"), JSON.stringify({
      compilerOptions: { baseUrl: ".", paths: { "@base/*": ["packages/*/src/*"] } }
    }));
    await writeFile(path.join(root, "apps/web/tsconfig.json"), JSON.stringify({
      extends: "../../tsconfig.base.json",
      compilerOptions: { paths: { "@web/*": ["apps/web/src/*"] } }
    }));
    await writeFile(path.join(root, "packages/core/package.json"), JSON.stringify({
      name: "@fixture/core",
      private: true,
      exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } },
      dependencies: { "@fixture/utils": "workspace:*" }
    }));
    await writeFile(path.join(root, "packages/utils/package.json"), JSON.stringify({
      name: "@fixture/utils",
      private: true,
      exports: { ".": "./src/index.ts" }
    }));
    await writeFile(path.join(root, "apps/web/package.json"), JSON.stringify({ name: "@fixture/web" }));
    await writeFile(path.join(root, "apps/web/src/main.ts"), [
      'import { format } from "@web/lib/format";',
      'import { core } from "@fixture/core";',
      "export const start = () => format(core);"
    ].join("\n"));
    await writeFile(path.join(root, "apps/web/src/lib/format.ts"), 'export const format = (v: string) => v.trim();\n');
    await writeFile(path.join(root, "apps/web/tests/main.test.ts"), 'import { start } from "../src/main";\nvoid start;\n');
    await writeFile(path.join(root, "packages/core/src/index.ts"), 'export const core = "core";\n');
    await writeFile(path.join(root, "packages/utils/src/index.ts"), 'export const utility = true;\n');

    const index = await scanRepository(root, { cacheDirectory });
    const main = index.files.find((file) => file.path === "apps/web/src/main.ts");
    assert.ok(main);
    assert.deepEqual(main.resolvedImports.sort(), [
      "apps/web/src/lib/format.ts",
      "packages/core/src/index.ts"
    ]);
    assert.equal(main.unresolvedLocalImports.length, 0);
    assert.equal(main.packageName, "@fixture/web");
    assert.deepEqual(index.packageEdges, [{ from: "@fixture/core", to: "@fixture/utils" }]);
    assert.deepEqual(index.tsconfigFiles, ["apps/web/tsconfig.json", "tsconfig.base.json"]);
    assert.equal(index.workspaces.filter((item) => !item.isRoot).length, 3);
    assert.equal(index.cache.cacheMisses, 5);

    const second = await scanRepository(root, { cacheDirectory });
    assert.equal(second.cache.cacheHits, 5);
    assert.equal(second.cache.cacheMisses, 0);

    await writeFile(path.join(root, "apps/web/src/lib/format.ts"), 'export const format = (v: string) => v.toUpperCase();\n');
    const third = await scanRepository(root, { cacheDirectory });
    assert.equal(third.cache.cacheHits, 4);
    assert.equal(third.cache.cacheMisses, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(cacheDirectory, { recursive: true, force: true });
  }
});

test("indexes python sources through the language adapter pipeline", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "forgeiq-python-"));
  try {
    await mkdir(path.join(root, "src/pkg/sub"), { recursive: true });
    await mkdir(path.join(root, "tests"), { recursive: true });
    await writeFile(path.join(root, "src/pkg/__init__.py"), "");
    await writeFile(path.join(root, "src/pkg/utils.py"), "def helper():\n    return 1\n");
    await writeFile(path.join(root, "src/top.py"), "VALUE = 1\n");
    await writeFile(path.join(root, "src/pkg/sub/deep.py"), [
      "from .. import utils",
      "from ...top import VALUE",
      "from .missing import nothing",
      "import os",
      "",
      "class Deep:",
      "    def run(self):",
      "        return VALUE"
    ].join("\n"));
    await writeFile(path.join(root, "tests/test_deep.py"), "from src.pkg.sub.deep import Deep\n");

    const index = await scanRepository(root, { cache: false });
    const deep = index.files.find((file) => file.path === "src/pkg/sub/deep.py");
    assert.ok(deep);
    assert.equal(deep.language, "python");
    assert.equal(deep.isTestFile, false);
    assert.deepEqual(deep.resolvedImports.sort(), ["src/pkg/__init__.py", "src/pkg/utils.py", "src/top.py"]);
    assert.deepEqual(deep.unresolvedLocalImports, [".missing"]);
    assert.ok(deep.symbols.some((symbol) => symbol.name === "Deep" && symbol.kind === "class"));
    assert.ok(deep.symbols.some((symbol) => symbol.name === "run" && symbol.kind === "method"));

    const testFile = index.files.find((file) => file.path === "tests/test_deep.py");
    assert.ok(testFile);
    assert.equal(testFile.isTestFile, true);
    assert.deepEqual(testFile.resolvedImports, ["src/pkg/sub/deep.py"]);

    // Python files never leak into TypeScript-oriented inventories.
    assert.ok(!index.files.some((file) => file.path.endsWith(".py") && file.language !== "python"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reports language coverage for recognized but unsupported sources", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "forgeiq-coverage-"));
  try {
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "svc"), { recursive: true });
    await writeFile(path.join(root, "src/app.ts"), "export const app = 1;\n");
    await writeFile(path.join(root, "src/tool.py"), "def main():\n    pass\n");
    await writeFile(path.join(root, "svc/main.go"), "package main\n");
    await writeFile(path.join(root, "svc/lib.rs"), "fn main() {}\n");
    await writeFile(path.join(root, "svc/util.java"), "class Util {}\n");
    await writeFile(path.join(root, "svc/big.go"), "package main\n" + "//".repeat(2_000_000));
    await writeFile(path.join(root, "notes.md"), "# not a source file\n");

    const index = await scanRepository(root, { cache: false, maxFileBytes: 1_000_000 });
    assert.deepEqual(index.languageCoverage.supported, { go: 1, python: 1, rust: 1, typescript: 1 });
    assert.deepEqual(index.languageCoverage.unsupported, { ".java": 1 });
    assert.equal(index.languageCoverage.oversizedSkipped, 1);
    assert.equal(index.languageCoverage.fileLimitReached, false);
    // Adapter-supported files are indexed; unsupported files are not.
    const rustFile = index.files.find((file) => file.path === "svc/lib.rs");
    assert.equal(rustFile?.language, "rust");
    const goFile = index.files.find((file) => file.path === "svc/main.go");
    assert.equal(goFile?.language, "go");
    assert.ok(!index.files.some((file) => file.path.endsWith(".java")));
    assert.equal(index.cache.scannedFiles, 4);

    const report = await createRepositoryContextReport(index, {
      repositoryRoot: root,
      base: null,
      head: null,
      files: []
    });
    assert.ok(report.warnings.some((warning) => warning.includes("without an analysis adapter")));
    const markdown = renderMarkdownReport(report);
    assert.ok(markdown.includes("## Language coverage"));
    assert.ok(markdown.includes(".java: 1 file(s)"));
    assert.ok(markdown.includes("skipped for exceeding the size limit"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
