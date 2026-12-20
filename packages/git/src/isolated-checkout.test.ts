import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  createIsolatedGitCheckout,
  validateGitSha,
  withIsolatedGitCheckout
} from "./isolated-checkout.js";

const execFileAsync = promisify(execFile);

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd: root, encoding: "utf8" });
  return stdout.trim();
}

test("validates and normalizes complete Git SHAs", () => {
  assert.equal(validateGitSha("A".repeat(40)), "a".repeat(40));
  assert.throws(() => validateGitSha("abc"), /full 40 or 64/i);
});

test("creates a detached exact-SHA checkout and always cleans it up", async () => {
  const parent = await mkdtemp(path.join(os.tmpdir(), "forgeiq-isolated-parent-"));
  const source = await mkdtemp(path.join(os.tmpdir(), "forgeiq-isolated-source-"));
  const bare = path.join(parent, "source.git");
  let checkedRoot = "";
  try {
    await git(parent, ["init", "--bare", "--quiet", bare]);
    await git(source, ["init", "--quiet"]);
    await git(source, ["config", "user.email", "test@forgeiq.local"]);
    await git(source, ["config", "user.name", "ForgeIQ Test"]);
    await writeFile(path.join(source, "tracked.txt"), "base\n");
    await git(source, ["add", "tracked.txt"]);
    await git(source, ["commit", "--quiet", "-m", "base"]);
    const baseSha = await git(source, ["rev-parse", "HEAD"]);
    await writeFile(path.join(source, "tracked.txt"), "head\n");
    await git(source, ["commit", "--quiet", "-am", "head"]);
    const headSha = await git(source, ["rev-parse", "HEAD"]);
    await git(source, ["remote", "add", "origin", bare]);
    await git(source, ["push", "--quiet", "origin", "HEAD"]);

    await withIsolatedGitCheckout({
      repositoryUrl: bare,
      baseSha,
      headSha,
      parentDirectory: parent,
      analyze: async (checkout) => {
        checkedRoot = checkout.root;
        assert.equal(await git(checkout.root, ["rev-parse", "HEAD"]), headSha);
        assert.equal(await git(checkout.root, ["rev-parse", `${baseSha}^{commit}`]), baseSha);
      }
    });

    await assert.rejects(stat(checkedRoot), /enoent/i);
  } finally {
    await rm(parent, { recursive: true, force: true });
    await rm(source, { recursive: true, force: true });
  }
});

test("aborts checkout when the signal is already cancelled", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    createIsolatedGitCheckout({
      repositoryUrl: "https://github.com/acme/sample.git",
      baseSha: "a".repeat(40),
      headSha: "b".repeat(40),
      signal: controller.signal
    }),
    /aborted/i
  );
});
