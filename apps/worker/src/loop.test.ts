import assert from "node:assert/strict";
import test from "node:test";
import { GitHubReviewWorkerLoop } from "./loop.js";

test("worker loop polls, reports run failures, and stops", async () => {
  let runs = 0;
  let errors = 0;
  const timers: Array<{ callback: () => void; delay: number }> = [];
  const loop = new GitHubReviewWorkerLoop({
    pollIntervalMs: 25,
    runOnce: async () => {
      runs++;
      if (runs === 1) throw new Error("temporary queue error");
      loop.stop();
      return { status: "idle" };
    },
    onError: () => { errors++; },
    setTimeout: (callback, delay) => {
      timers.push({ callback, delay });
      queueMicrotask(callback);
      return {} as ReturnType<typeof setTimeout>;
    },
    clearTimeout: () => {}
  });
  await loop.run();
  assert.equal(runs, 2);
  assert.equal(errors, 1);
  assert.ok(timers.every((timer) => timer.delay === 25));
});
