import assert from "node:assert/strict";
import test from "node:test";
import { readTopic } from "./schedule.ts";
import { initialState } from "./types.ts";

test("首轮之后是两天", () => {
  const { state, intervalBefore } = readTopic(initialState("a"), "2026-01-10");
  assert.equal(intervalBefore, null);
  assert.equal(state.intervalDays, 2);
  assert.equal(state.last, "2026-01-10");
  assert.equal(state.due, "2026-01-12");
  assert.equal(state.reps, 1);
});

test("间隔逐轮翻倍", () => {
  const first = readTopic(initialState("a"), "2026-01-10").state;
  const second = readTopic(first, "2026-01-12");
  assert.equal(second.intervalBefore, 2);
  assert.equal(second.state.intervalDays, 4);
  assert.equal(second.state.due, "2026-01-16");
  assert.equal(second.state.reps, 2);
});

test("A-Factor 可注入，默认 2.0", () => {
  assert.equal(readTopic(initialState("a"), "2026-01-10", 3).state.intervalDays, 3);
  assert.equal(readTopic(initialState("a"), "2026-01-10").state.intervalDays, 2);
});

test("跨月跨年不出错", () => {
  const { state } = readTopic({ ...initialState("a"), intervalDays: 20 }, "2026-12-25");
  assert.equal(state.due, "2027-02-03");
});

test("读了不改优先级、不了结、不动阅读点", () => {
  const before = { ...initialState("a"), priority: 30, read: "某一句" };
  const after = readTopic(before, "2026-01-10").state;
  assert.equal(after.priority, 30);
  assert.equal(after.retired, false);
  assert.equal(after.read, "某一句");
});
