import test from "node:test";
import assert from "node:assert/strict";
import {
  LanguageAdapterRegistry,
  defaultLanguageAdapterRegistry,
  pythonAdapter,
  typescriptAdapter,
  type LanguageAdapter
} from "./languages/index.js";
import type { WalkedFile } from "./walk.js";

function walked(relativePath: string, content: string): { file: WalkedFile; content: string; contentHash: string } {
  return {
    file: { absolutePath: `/repo/${relativePath}`, relativePath, bytes: Buffer.byteLength(content) },
    content,
    contentHash: "hash"
  };
}

test("registry claims each adapter's extensions exactly once", () => {
  const registry = defaultLanguageAdapterRegistry();
  assert.equal(registry.adapterForPath("src/app.ts")?.id, "typescript");
  assert.equal(registry.adapterForPath("src/app.tsx")?.id, "typescript");
  assert.equal(registry.adapterForPath("src/app.py")?.id, "python");
  assert.equal(registry.adapterForPath("src/app.pyi")?.id, "python");
  assert.equal(registry.adapterForPath("src/app.md"), null);
  assert.equal(registry.adapterForPath("Makefile"), null);
  const extensions = registry.extensions();
  assert.ok(extensions.has(".ts"));
  assert.ok(extensions.has(".py"));
  assert.equal(extensions.size, typescriptAdapter.extensions.length + pythonAdapter.extensions.length);
});

test("every registered adapter satisfies the indexing contract deterministically", async () => {
  const registry = defaultLanguageAdapterRegistry();
  const fixtures: Array<{ path: string; content: string }> = [
    { path: "src/sample.ts", content: "import { x } from './x';\nexport function run(): number { return x; }\n" },
    { path: "src/sample.py", content: "import os\nfrom . import sibling\n\ndef run():\n    return 1\n" }
  ];
  for (const adapter of registry.list()) {
    const fixture = fixtures.find((item) => adapter.extensions.some((ext) => item.path.endsWith(ext)));
    assert.ok(fixture, `no fixture for adapter ${adapter.id}`);
    const input = walked(fixture.path, fixture.content);
    const first = await adapter.index(input);
    const second = await adapter.index(input);
    assert.equal(first.path, fixture.path);
    assert.ok(first.lineCount > 0);
    assert.ok(Array.isArray(first.imports));
    assert.ok(Array.isArray(first.symbols));
    assert.deepEqual(first, second);
  }
});

test("typescript adapter preserves compiler-API indexing behavior", async () => {
  const input = walked(
    "src/sample.ts",
    "import { helper } from './helper';\nexport async function run(input: string) { return helper(input); }\nexport class Store {}\n"
  );
  const indexed = await typescriptAdapter.index(input);
  assert.equal(indexed.language, "typescript");
  assert.deepEqual(indexed.imports, ["./helper"]);
  assert.ok(indexed.symbols.some((symbol) => symbol.name === "run" && symbol.kind === "function" && symbol.async));
  assert.ok(indexed.symbols.some((symbol) => symbol.name === "Store" && symbol.kind === "class"));
});

test("python adapter extracts imports and def/class symbols with locations", async () => {
  const content = [
    "import os",
    "import json, re",
    "from . import sibling",
    "from ..pkg import utils",
    "from __future__ import annotations",
    "",
    "class Store:",
    "    def save(self):",
    "        pass",
    "",
    "async def run():",
    "    return 1"
  ].join("\n");
  const indexed = await pythonAdapter.index(walked("pkg/main.py", content));
  assert.equal(indexed.language, "python");
  assert.equal(indexed.isTestFile, false);
  assert.deepEqual(indexed.imports, [".", "..pkg", ".sibling", "__future__", "json", "os", "re"]);
  const names = indexed.symbols.map((symbol) => `${symbol.kind}:${symbol.name}:${symbol.async}`);
  assert.ok(names.includes("class:Store:false"));
  assert.ok(names.includes("method:save:false"));
  assert.ok(names.includes("function:run:true"));
  assert.equal(indexed.symbols.find((symbol) => symbol.name === "run")?.line, 11);
});

test("python adapter marks test files and tolerates binary content", async () => {
  const testFile = await pythonAdapter.index(walked("tests/test_app.py", "def test_x():\n    pass\n"));
  assert.equal(testFile.isTestFile, true);
  const binary = await pythonAdapter.index(walked("src/blob.py", "const x = \"\0\";\n"));
  assert.equal(binary.language, "unknown");
  assert.equal(binary.lineCount, 0);
});

test("python adapter resolves relative and absolute local imports only", () => {
  const knownFiles = new Set([
    "src/pkg/__init__.py",
    "src/pkg/utils.py",
    "src/pkg/sub/__init__.py",
    "src/pkg/sub/deep.py",
    "src/top.py",
    "tests/test_pkg.py"
  ]);
  const context = { root: "/repo", knownFiles };

  assert.equal(pythonAdapter.resolveLocalImport?.("src/pkg/main.py", ".utils", context), "src/pkg/utils.py");
  assert.equal(pythonAdapter.resolveLocalImport?.("src/pkg/main.py", "..top", context), "src/top.py");
  assert.equal(pythonAdapter.resolveLocalImport?.("src/pkg/sub/deep.py", "..utils", context), "src/pkg/utils.py");
  assert.equal(pythonAdapter.resolveLocalImport?.("src/pkg/sub/deep.py", "...utils", context), null);
  assert.equal(pythonAdapter.resolveLocalImport?.("src/pkg/main.py", ".", context), "src/pkg/__init__.py");
  assert.equal(pythonAdapter.resolveLocalImport?.("tests/test_pkg.py", "src.top", context), "src/top.py");
  // Third-party and stdlib modules never resolve.
  assert.equal(pythonAdapter.resolveLocalImport?.("src/pkg/main.py", "os", context), null);
  assert.equal(pythonAdapter.resolveLocalImport?.("src/pkg/main.py", "django.db", context), null);
  assert.equal(pythonAdapter.resolveLocalImport?.("src/pkg/main.py", ".missing", context), null);
});

test("adapter contract rejects duplicate extension claims", () => {
  const duplicate: LanguageAdapter = { id: "dup", extensions: [".ts"], index: async () => { throw new Error("unused"); } };
  assert.throws(() => new LanguageAdapterRegistry([typescriptAdapter, duplicate]), /Duplicate/);
});
