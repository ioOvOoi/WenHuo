import assert from "node:assert/strict";
import test from "node:test";
import type { Event } from "./journal.ts";
import { nextInterval, projectTopics } from "./project.ts";

function at(n: number): number {
  return 1_700_000_000_000 + n * 1000;
}

test("读一轮算到期日", () => {
  const { states } = projectTopics([
    {
      kind: "read",
      at: at(1),
      id: "a",
      day: "2026-01-10",
      intervalBefore: null,
    },
  ]);
  const state = states.get("a");
  assert.equal(state?.reps, 1);
  assert.equal(state?.last, "2026-01-10");
  assert.equal(state?.intervalDays, 2);
  assert.equal(state?.due, "2026-01-12");
});

test("间隔逐轮翻倍", () => {
  const events: Event[] = [
    {
      kind: "read",
      at: at(1),
      id: "a",
      day: "2026-01-10",
      intervalBefore: null,
    },
    { kind: "read", at: at(2), id: "a", day: "2026-01-12", intervalBefore: 2 },
    { kind: "read", at: at(3), id: "a", day: "2026-01-16", intervalBefore: 4 },
  ];
  const state = projectTopics(events).states.get("a");
  assert.equal(state?.reps, 3);
  assert.equal(state?.intervalDays, 8);
  assert.equal(state?.due, "2026-01-24");
});

test("优先级取最后一条，并夹在 0 到 100", () => {
  const { states } = projectTopics([
    { kind: "priority", at: at(1), id: "a", value: 30 },
    { kind: "priority", at: at(2), id: "a", value: 10 },
  ]);
  assert.equal(states.get("a")?.priority, 10);

  const clamped = projectTopics([
    { kind: "priority", at: at(1), id: "b", value: 999 },
  ]);
  assert.equal(clamped.states.get("b")?.priority, 100);

  const negative = projectTopics([
    { kind: "priority", at: at(1), id: "c", value: -5 },
  ]);
  assert.equal(negative.states.get("c")?.priority, 0);
});

test("了结之后 retired 为真", () => {
  const { states } = projectTopics([{ kind: "retire", at: at(1), id: "a" }]);
  assert.equal(states.get("a")?.retired, true);
});

test("推迟把到期日往后挪，不记欠账", () => {
  const { states } = projectTopics([
    {
      kind: "read",
      at: at(1),
      id: "a",
      day: "2026-01-10",
      intervalBefore: null,
    },
    { kind: "postpone", at: at(2), id: "a", days: 3 },
  ]);
  const state = states.get("a");
  assert.equal(state?.due, "2026-01-15");
  assert.equal(state?.intervalDays, 5);
  assert.equal(state?.reps, 1);
});

test("还没到期就推后，从今天算起", () => {
  const { states } = projectTopics([
    {
      kind: "postpone",
      at: Date.parse("2026-02-01T09:00:00Z"),
      id: "a",
      days: 2,
    },
  ]);
  assert.equal(states.get("a")?.due, "2026-02-03");
});

test("推迟的天数至少算 1", () => {
  const { states } = projectTopics([
    {
      kind: "postpone",
      at: Date.parse("2026-02-01T09:00:00Z"),
      id: "a",
      days: 0,
    },
  ]);
  assert.equal(states.get("a")?.due, "2026-02-02");
});

test("切片认父", () => {
  const { states } = projectTopics([
    { kind: "extract", at: at(1), parent: "a", child: "b" },
  ]);
  assert.equal(states.get("b")?.parent, "a");
  assert.equal(states.get("a")?.parent, null);
});

test("切片继承父条目当时的优先级", () => {
  const { states } = projectTopics([
    { kind: "priority", at: at(1), id: "a", value: 10 },
    { kind: "extract", at: at(2), parent: "a", child: "b" },
  ]);
  assert.equal(states.get("b")?.priority, 10);
});

test("切片出生后父条目改优先级，已出生的切片不跟着变", () => {
  const { states } = projectTopics([
    { kind: "priority", at: at(1), id: "a", value: 10 },
    { kind: "extract", at: at(2), parent: "a", child: "b" },
    { kind: "priority", at: at(3), id: "a", value: 80 },
  ]);
  assert.equal(states.get("a")?.priority, 80);
  assert.equal(states.get("b")?.priority, 10);
});

test("父条目没设过优先级时，切片取默认值", () => {
  const { states } = projectTopics([
    { kind: "extract", at: at(1), parent: "a", child: "b" },
  ]);
  assert.equal(states.get("b")?.priority, 50);
});

test("阅读点取最后一条", () => {
  const { states } = projectTopics([
    { kind: "point", at: at(1), id: "a", anchor: "第一句" },
    { kind: "point", at: at(2), id: "a", anchor: "第二句" },
  ]);
  assert.equal(states.get("a")?.read, "第二句");
});

test("评分事件在阶段 1 被忽略", () => {
  const { states } = projectTopics([
    { kind: "grade", at: at(1), id: "a", grade: "good", elapsed: 4 },
  ]);
  assert.equal(states.size, 0);
});

test("重放结果与事件顺序无关，只与最后一条有关", () => {
  const events: Event[] = [
    { kind: "priority", at: at(1), id: "a", value: 80 },
    { kind: "priority", at: at(2), id: "a", value: 20 },
  ];
  assert.equal(projectTopics(events).states.get("a")?.priority, 20);
});

test("nextInterval 最少一天", () => {
  assert.equal(nextInterval(null, 2.0), 2);
  assert.equal(nextInterval(4, 2.0), 8);
  assert.equal(nextInterval(1, 0.1), 1);
  assert.equal(nextInterval(0, 2.0), 2);
  assert.equal(nextInterval(null, Number.POSITIVE_INFINITY), 1);
});

test("没有事件的 id 不会出现在状态表里", () => {
  assert.equal(projectTopics([]).states.size, 0);
});
