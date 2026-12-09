import assert from "node:assert/strict";
import test from "node:test";
import { addDays } from "./day.ts";
import { nextIntervalDays, nextMemory } from "./fsrs.ts";
import { readTopic } from "./schedule.ts";
import { initialState } from "./types.ts";

test("首轮按 FSRS 的 good 排期", () => {
  const memory = nextMemory(null, 0, "good");
  const interval = nextIntervalDays(memory);
  const { state, intervalBefore, elapsed } = readTopic(
    initialState("a"),
    "2026-01-10"
  );
  assert.equal(intervalBefore, null);
  assert.equal(elapsed, 0);
  assert.equal(state.intervalDays, interval);
  assert.equal(state.last, "2026-01-10");
  assert.equal(state.due, addDays("2026-01-10", interval));
  assert.equal(state.reps, 1);
  assert.equal(state.stability, memory.stability);
  assert.ok(interval >= 1);
});

test("下一轮用距上次阅读的天数，评分仍是 good", () => {
  const first = readTopic(initialState("a"), "2026-01-10");
  const due = first.state.due;
  assert.ok(due);
  const second = readTopic(first.state, due);
  const memory = nextMemory(
    {
      stability: first.state.stability ?? 0,
      stabilityFast: first.state.stabilityFast ?? 0,
      difficulty: first.state.difficulty ?? 0,
    },
    first.state.intervalDays ?? 0,
    "good"
  );
  assert.equal(second.elapsed, first.state.intervalDays);
  assert.equal(second.intervalBefore, first.state.intervalDays);
  assert.equal(second.state.intervalDays, nextIntervalDays(memory));
  assert.equal(second.state.reps, 2);
  assert.equal(second.state.due, addDays(due, second.state.intervalDays ?? 0));
});

test("读了不改优先级、不了结", () => {
  const before = { ...initialState("a"), priority: 30 };
  const after = readTopic(before, "2026-01-10").state;
  assert.equal(after.priority, 30);
  assert.equal(after.retired, false);
});
