import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  resolveLockfileVersions,
  findResolvedVersion,
  LOCKFILE_PATHS
} from "./lockfile.js";

describe("LOCKFILE_PATHS", () => {
  it("lists the four known lockfile names", () => {
    assert.deepEqual([...LOCKFILE_PATHS], [
      "pnpm-lock.yaml",
      "package-lock.json",
      "yarn.lock",
      "npm-shrinkwrap.json"
    ]);
  });
});

describe("resolveLockfileVersions", () => {
  it("returns an empty array when no lockfiles exist", async () => {
    const resolutions = await resolveLockfileVersions("/nonexistent-dir-xyz");
    assert.equal(resolutions.length, 0);
  });

  it("parses a package-lock.json (lockfileVersion 2+) with node_modules paths", async () => {
    // Create a temp dir with a package-lock.json.
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "forgeiq-sbom-test-"));
    try {
      await fs.writeFile(
        path.join(dir, "package-lock.json"),
        JSON.stringify({
          lockfileVersion: 2,
          packages: {
            "node_modules/lodash": { version: "4.17.21" },
            "node_modules/@scope/tool": { version: "1.2.3" },
            "node_modules/foo": { version: "0.0.1" }
          }
        })
      );
      const resolutions = await resolveLockfileVersions(dir);
      assert.equal(resolutions.length, 1);
      const resolution = resolutions[0]!;
      assert.equal(resolution.packageManager, "npm");
      assert.equal(resolution.resolvedVersions.get("lodash"), "4.17.21");
      assert.equal(resolution.resolvedVersions.get("@scope/tool"), "1.2.3");
      assert.equal(resolution.resolvedVersions.get("foo"), "0.0.1");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("parses a package-lock.json (lockfileVersion 1) with top-level dependencies", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "forgeiq-sbom-test-"));
    try {
      await fs.writeFile(
        path.join(dir, "package-lock.json"),
        JSON.stringify({
          lockfileVersion: 1,
          dependencies: {
            lodash: { version: "4.17.21" },
            express: { version: "4.18.2" }
          }
        })
      );
      const resolutions = await resolveLockfileVersions(dir);
      assert.equal(resolutions.length, 1);
      assert.equal(resolutions[0]!.resolvedVersions.get("lodash"), "4.17.21");
      assert.equal(resolutions[0]!.resolvedVersions.get("express"), "4.18.2");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("parses a yarn.lock file", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "forgeiq-sbom-test-"));
    try {
      await fs.writeFile(
        path.join(dir, "yarn.lock"),
        `lodash@^4.17.21:\n  version "4.17.21"\n  resolved "https://registry.npmjs.org/lodash/-/lodash-4.17.21.tgz"\n\n"@scope/tool@1.2.3":\n  version "1.2.3"\n  resolved "https://registry.npmjs.org/@scope/tool/-/tool-1.2.3.tgz"\n`
      );
      const resolutions = await resolveLockfileVersions(dir);
      assert.equal(resolutions.length, 1);
      assert.equal(resolutions[0]!.packageManager, "yarn");
      assert.equal(resolutions[0]!.resolvedVersions.get("lodash"), "4.17.21");
      assert.equal(resolutions[0]!.resolvedVersions.get("@scope/tool"), "1.2.3");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("parses a pnpm-lock.yaml file", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "forgeiq-sbom-test-"));
    try {
      await fs.writeFile(
        path.join(dir, "pnpm-lock.yaml"),
        `lockfileVersion: 9\nimporters:\n  .:\n    dependencies:\n      lodash: ^4.17.21\npackages:\n  'lodash@4.17.21':\n    name: lodash\n    version: 4.17.21\n  '@scope/tool@1.2.3':\n    name: @scope/tool\n    version: 1.2.3\n`
      );
      const resolutions = await resolveLockfileVersions(dir);
      assert.equal(resolutions.length, 1);
      assert.equal(resolutions[0]!.packageManager, "pnpm");
      assert.equal(resolutions[0]!.resolvedVersions.get("lodash"), "4.17.21");
      assert.equal(resolutions[0]!.resolvedVersions.get("@scope/tool"), "1.2.3");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("skips missing lockfiles and continues with others", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "forgeiq-sbom-test-"));
    try {
      // Only yarn.lock present.
      await fs.writeFile(path.join(dir, "yarn.lock"), `lodash@^4.17.21:\n  version "4.17.21"\n`);
      const resolutions = await resolveLockfileVersions(dir);
      assert.equal(resolutions.length, 1);
      assert.equal(resolutions[0]!.packageManager, "yarn");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("handles malformed JSON lockfiles gracefully", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "forgeiq-sbom-test-"));
    try {
      await fs.writeFile(path.join(dir, "package-lock.json"), "{ not valid json");
      const resolutions = await resolveLockfileVersions(dir);
      assert.equal(resolutions.length, 0);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe("findResolvedVersion", () => {
  it("returns the first matching version across resolutions", () => {
    const resolutions = [
      {
        lockfilePath: "pnpm-lock.yaml",
        packageManager: "pnpm" as const,
        resolvedVersions: new Map([["lodash", "4.17.21"]])
      },
      {
        lockfilePath: "package-lock.json",
        packageManager: "npm" as const,
        resolvedVersions: new Map([["lodash", "4.17.22"], ["express", "4.18.2"]])
      }
    ];
    assert.equal(findResolvedVersion(resolutions, "lodash"), "4.17.21");
    assert.equal(findResolvedVersion(resolutions, "express"), "4.18.2");
    assert.equal(findResolvedVersion(resolutions, "nonexistent"), undefined);
  });
});
