import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCycloneDxSbom } from "./sbom.js";
import type { PackageManifestScan } from "./malware.js";

const NOW = new Date("2026-01-01T00:00:00.000Z");

const scans: PackageManifestScan[] = [
  {
    path: "package.json",
    name: "root",
    dependencies: [
      { name: "lodash", range: "^4.17.21", ecosystem: "npm", manifestPath: "package.json", dependencyType: "dependencies" },
      { name: "@scope/tool", range: "1.2.3", ecosystem: "npm", manifestPath: "package.json", dependencyType: "devDependencies" },
      { name: "lodash", range: "^4.17.21", ecosystem: "npm", manifestPath: "packages/a/package.json", dependencyType: "dependencies" }
    ]
  }
];

describe("buildCycloneDxSbom", () => {
  it("produces a valid CycloneDX 1.5 document", () => {
    const sbom = buildCycloneDxSbom(scans, { name: "o/r", now: NOW });
    assert.equal(sbom.bomFormat, "CycloneDX");
    assert.equal(sbom.specVersion, "1.5");
    assert.equal(sbom.metadata.component?.name, "o/r");
    // lodash@^4.17.21 deduplicated across manifests
    assert.equal(sbom.components.length, 2);
    const lodash = sbom.components.find((c) => c.name === "lodash")!;
    assert.equal(lodash.purl, "pkg:npm/lodash@%5E4.17.21");
    assert.equal(lodash.scope, "required");
    const scoped = sbom.components.find((c) => c.name === "@scope/tool")!;
    assert.equal(scoped.scope, "dev");
    assert.ok(scoped.purl?.startsWith("pkg:npm/%40scope/tool@"));
  });

  it("emits resolved lockfile versions when available", () => {
    const scansWithResolved: PackageManifestScan[] = [
      {
        path: "package.json",
        name: "root",
        dependencies: [
          { name: "lodash", range: "^4.17.20", resolvedVersion: "4.17.21", ecosystem: "npm", manifestPath: "package.json", dependencyType: "dependencies" },
          { name: "express", range: "^4.18.0", resolvedVersion: "4.18.2", ecosystem: "npm", manifestPath: "package.json", dependencyType: "dependencies" }
        ]
      }
    ];
    const sbom = buildCycloneDxSbom(scansWithResolved, { name: "o/r", now: NOW });
    const lodash = sbom.components.find((c) => c.name === "lodash")!;
    assert.equal(lodash.version, "4.17.21");
    assert.equal(lodash.purl, "pkg:npm/lodash@4.17.21");
    const express = sbom.components.find((c) => c.name === "express")!;
    assert.equal(express.version, "4.18.2");
    const lodashProp = lodash.properties?.find((p) => p.name === "forgeiq:resolved-version");
    assert.equal(lodashProp?.value, "4.17.21");
  });

  it("falls back to declared range when no resolved version is present", () => {
    const scansFallback: PackageManifestScan[] = [
      {
        path: "package.json",
        name: "root",
        dependencies: [
          { name: "lodash", range: "^4.17.20", ecosystem: "npm", manifestPath: "package.json", dependencyType: "dependencies" }
        ]
      }
    ];
    const sbom = buildCycloneDxSbom(scansFallback, { name: "o/r", now: NOW });
    const lodash = sbom.components.find((c) => c.name === "lodash")!;
    assert.equal(lodash.version, "^4.17.20");
    assert.equal(lodash.purl, "pkg:npm/lodash@%5E4.17.20");
  });

  it("deduplicates by resolved version across manifests", () => {
    const scans: PackageManifestScan[] = [
      {
        path: "package.json",
        name: "root",
        dependencies: [
          { name: "lodash", range: "^4.17.20", resolvedVersion: "4.17.21", ecosystem: "npm", manifestPath: "package.json", dependencyType: "dependencies" },
          { name: "lodash", range: "~4.17.0", resolvedVersion: "4.17.21", ecosystem: "npm", manifestPath: "packages/a/package.json", dependencyType: "dependencies" }
        ]
      }
    ];
    const sbom = buildCycloneDxSbom(scans, { name: "o/r", now: NOW });
    assert.equal(sbom.components.length, 1);
    const lodash = sbom.components[0]!;
    assert.equal(lodash.version, "4.17.21");
  });
});
