import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  LanguageAdapterRegistry,
  defaultLanguageAdapterRegistry,
  goAdapter,
  pythonAdapter,
  rustAdapter,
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
  assert.equal(registry.adapterForPath("src/app.rs")?.id, "rust");
  assert.equal(registry.adapterForPath("src/app.go")?.id, "go");
  assert.equal(registry.adapterForPath("src/app.md"), null);
  assert.equal(registry.adapterForPath("Makefile"), null);
  const extensions = registry.extensions();
  assert.ok(extensions.has(".ts"));
  assert.ok(extensions.has(".py"));
  assert.ok(extensions.has(".rs"));
  assert.ok(extensions.has(".go"));
  assert.equal(extensions.size, typescriptAdapter.extensions.length + pythonAdapter.extensions.length + rustAdapter.extensions.length + goAdapter.extensions.length);
});

test("every registered adapter satisfies the indexing contract deterministically", async () => {
  const registry = defaultLanguageAdapterRegistry();
  const fixtures: Array<{ path: string; content: string }> = [
    { path: "src/sample.ts", content: "import { x } from './x';\nexport function run(): number { return x; }\n" },
    { path: "src/sample.py", content: "import os\nfrom . import sibling\n\ndef run():\n    return 1\n" },
    { path: "src/sample.rs", content: "use std::collections::HashMap;\nuse crate::util::helper;\n\npub fn run() {}\n" },
    { path: "src/sample.go", content: "package sample\n\nimport \"fmt\"\n\nfunc Run() {\n\tfmt.Println(\"hi\")\n}\n" }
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

test("rust adapter extracts use/mod imports and item symbols with locations", async () => {
  const content = [
    "use std::collections::HashMap;",
    "use crate::util::{helper, other};",
    "use crate::config::Settings as Config;",
    "use super::shared::State;",
    "mod local;",
    "pub mod nested {",
    "    pub fn inner() {}",
    "}",
    "",
    "pub struct Store {",
    "    map: HashMap<String, String>,",
    "}",
    "",
    "impl Store {",
    "    pub async fn save(&self) {}",
    "}",
    "",
    "pub enum Mode { Fast, Slow }",
    "trait Loader {",
    "    fn load(&self);",
    "}",
    "const LIMIT: usize = 10;",
    "type Result<T> = std::result::Result<T, Error>;"
  ].join("\n");
  const indexed = await rustAdapter.index(walked("src/main.rs", content));
  assert.equal(indexed.language, "rust");
  assert.deepEqual(indexed.imports, [
    "crate::config::Settings",
    "crate::util",
    "self::local",
    "std::collections::HashMap",
    "super::shared::State"
  ].sort());
  assert.ok(indexed.exports.includes("Store"));
  assert.ok(indexed.exports.includes("Mode"));
  const byName = new Map(indexed.symbols.map((symbol) => [symbol.name, symbol]));
  assert.equal(byName.get("Store")?.kind, "class");
  assert.equal(byName.get("Store")?.exported, true);
  assert.equal(byName.get("Mode")?.kind, "enum");
  assert.equal(byName.get("Loader")?.kind, "interface");
  assert.equal(byName.get("save")?.kind, "method");
  assert.equal(byName.get("save")?.async, true);
  assert.equal(byName.get("inner")?.kind, "method");
  assert.equal(byName.get("LIMIT")?.kind, "variable");
  assert.equal(byName.get("Result")?.kind, "type");
  assert.equal(byName.get("run")?.line, undefined);
});

test("rust adapter tolerates binary content and multiline use statements", async () => {
  const binary = await rustAdapter.index(walked("src/blob.rs", "const x = \"\0\";\n"));
  assert.equal(binary.language, "unknown");
  assert.equal(binary.lineCount, 0);

  const multiline = await rustAdapter.index(walked(
    "src/lib.rs",
    "use crate::foo::{\n    bar,\n    baz,\n};\nuse std::fmt;\n"
  ));
  assert.ok(multiline.imports.includes("crate::foo"));
  assert.ok(multiline.imports.includes("std::fmt"));
});

test("rust adapter resolves crate, self, super and mod-declaration imports only", () => {
  const knownFiles = new Set([
    "src/lib.rs",
    "src/util.rs",
    "src/util/helper.rs",
    "src/config/mod.rs",
    "src/foo/bar.rs",
    "src/foo/baz.rs",
    "src/foo/bar/qux.rs",
    "tests/integration_test.rs"
  ]);
  const context = { root: "/repo", knownFiles };

  assert.equal(rustAdapter.resolveLocalImport?.("src/main.rs", "crate::util", context), "src/util.rs");
  assert.equal(rustAdapter.resolveLocalImport?.("src/main.rs", "crate::util::helper", context), "src/util/helper.rs");
  assert.equal(rustAdapter.resolveLocalImport?.("src/main.rs", "crate::config::Settings", context), "src/config/mod.rs");
  assert.equal(rustAdapter.resolveLocalImport?.("src/foo/bar.rs", "self::qux", context), "src/foo/bar/qux.rs");
  assert.equal(rustAdapter.resolveLocalImport?.("src/foo/bar.rs", "super::baz", context), "src/foo/baz.rs");
  assert.equal(rustAdapter.resolveLocalImport?.("src/foo/bar.rs", "crate::missing", context), null);
  // External crates and stdlib modules never resolve.
  assert.equal(rustAdapter.resolveLocalImport?.("src/main.rs", "serde::Serialize", context), null);
  assert.equal(rustAdapter.resolveLocalImport?.("src/main.rs", "std::collections::HashMap", context), null);
});

test("go adapter extracts imports, package name and top-level symbols", async () => {
  const content = [
    "// Package sample demonstrates the adapter.",
    "package sample",
    "",
    "import \"fmt\"",
    "import (",
    "\t\"context\"",
    "\talias \"example.com/acme/widgets/pkg/util\"",
    "\t_ \"example.com/acme/widgets/internal/sideeffect\"",
    "\t. \"example.com/acme/widgets/pkg/dot\"",
    ")",
    "",
    "type Store struct {",
    "\tmu sync.Mutex",
    "}",
    "",
    "type Loader interface {",
    "\tLoad(ctx context.Context) error",
    "}",
    "",
    "type Mode int",
    "",
    "const (",
    "\tFast Mode = iota",
    "\tSlow",
    ")",
    "",
    "var DefaultStore = &Store{}",
    "",
    "func (s *Store) Save(ctx context.Context) error {",
    "\treturn nil",
    "}",
    "",
    "func Run(input string) string {",
    "\treturn input",
    "}",
    ""
  ].join("\n");
  const indexed = await goAdapter.index(walked("pkg/sample/main.go", content));
  assert.equal(indexed.language, "go");
  assert.equal(indexed.packageName, "sample");
  assert.deepEqual(indexed.imports, [
    "context",
    "example.com/acme/widgets/internal/sideeffect",
    "example.com/acme/widgets/pkg/dot",
    "example.com/acme/widgets/pkg/util",
    "fmt"
  ]);
  const byName = new Map(indexed.symbols.map((symbol) => [symbol.name, symbol]));
  assert.equal(byName.get("Store")?.kind, "class");
  assert.equal(byName.get("Loader")?.kind, "interface");
  assert.equal(byName.get("Mode")?.kind, "type");
  assert.equal(byName.get("Fast")?.kind, "variable");
  assert.equal(byName.get("Slow")?.kind, "variable");
  assert.equal(byName.get("DefaultStore")?.kind, "variable");
  assert.equal(byName.get("Save")?.kind, "method");
  assert.equal(byName.get("Run")?.kind, "function");
  assert.ok(indexed.exports.includes("Store"));
  assert.ok(indexed.exports.includes("Run"));
  assert.ok(!indexed.exports.includes("mu"));
});

test("go adapter marks _test.go files and tolerates binary content", async () => {
  const testFile = await goAdapter.index(walked("pkg/util/util_test.go", "package util\n"));
  assert.equal(testFile.isTestFile, true);
  const binary = await goAdapter.index(walked("pkg/blob.go", "package blob\nvar x = \"\0\"\n"));
  assert.equal(binary.language, "unknown");
  assert.equal(binary.lineCount, 0);
});

test("go adapter resolves relative and module-local imports only", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "forgeiq-go-"));
  try {
    writeFileSync(path.join(root, "go.mod"), "module example.com/acme/widgets\n\ngo 1.22\n");
    const knownFiles = new Set([
      "cmd/app/main.go",
      "cmd/app/local/local.go",
      "cmd/app/local/local_test.go",
      "pkg/util/util.go",
      "pkg/util/util_test.go",
      "pkg/util/sub/inner.go",
      "README.md"
    ]);
    const context = { root, knownFiles };

    assert.equal(goAdapter.resolveLocalImport?.("cmd/app/main.go", "./local", context), "cmd/app/local/local.go");
    assert.equal(goAdapter.resolveLocalImport?.("cmd/app/main.go", "../app/local", context), "cmd/app/local/local.go");
    assert.equal(goAdapter.resolveLocalImport?.("pkg/util/util.go", "./sub", context), "pkg/util/sub/inner.go");
    // Module paths declared by go.mod resolve against the repository root.
    assert.equal(
      goAdapter.resolveLocalImport?.("cmd/app/main.go", "example.com/acme/widgets/pkg/util", context),
      "pkg/util/util.go"
    );
    assert.equal(
      goAdapter.resolveLocalImport?.("cmd/app/main.go", "example.com/acme/widgets", context),
      null
    );
    // Standard library and third-party modules never resolve.
    assert.equal(goAdapter.resolveLocalImport?.("cmd/app/main.go", "fmt", context), null);
    assert.equal(goAdapter.resolveLocalImport?.("cmd/app/main.go", "github.com/other/repo/pkg", context), null);
    assert.equal(goAdapter.resolveLocalImport?.("cmd/app/main.go", "./missing", context), null);
    // Relative specifiers cannot escape the repository root.
    assert.equal(goAdapter.resolveLocalImport?.("cmd/app/main.go", "../../outside", context), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adapter contract rejects duplicate extension claims", () => {
  const duplicate: LanguageAdapter = { id: "dup", extensions: [".ts"], index: async () => { throw new Error("unused"); } };
  assert.throws(() => new LanguageAdapterRegistry([typescriptAdapter, duplicate]), /Duplicate/);
});
