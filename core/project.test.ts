import assert from "node:assert/strict";
import test from "node:test";
import { addDays, dayKey } from "./day.ts";
import { nextIntervalDays, nextMemory } from "./fsrs.ts";
import type { Event } from "./journal.ts";
import { projectTopics } from "./project.ts";

function at(n: number): number {
  return 1_700_000_000_000 + n * 1000;
}

test("读一轮按 FSRS 的 good 算到期日", () => {
  const memory = nextMemory(null, 0, "good");
  const interval = nextIntervalDays(memory);
  const { states } = projectTopics([
    {
      kind: "read",
      at: at(1),
      id: "a",
      day: "2026-01-10",
      intervalBefore: null,
      elapsed: 0,
      grade: "good",
    },
  ]);
  const state = states.get("a");
  assert.equal(state?.reps, 1);
  assert.equal(state?.last, "2026-01-10");
  assert.equal(state?.intervalDays, interval);
  assert.equal(state?.due, addDays("2026-01-10", interval));
  assert.equal(state?.stability, memory.stability);
});

test("旧的 read 事件没有 grade 时仍按 good 重放", () => {
  const memory = nextMemory(null, 0, "good");
  const interval = nextIntervalDays(memory);
  const day2 = addDays("2026-01-10", interval);
  const second = nextMemory(memory, interval, "good");
  const events: Event[] = [
    {
      kind: "read",
      at: at(1),
      id: "a",
      day: "2026-01-10",
      intervalBefore: null,
    },
    {
      kind: "read",
      at: at(2),
      id: "a",
      day: day2,
      intervalBefore: interval,
    },
  ];
  const state = projectTopics(events).states.get("a");
  assert.equal(state?.reps, 2);
  assert.equal(state?.intervalDays, nextIntervalDays(second));
  assert.equal(state?.due, addDays(day2, nextIntervalDays(second)));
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

test("推迟把到期日往后挪，不改 FSRS 记忆", () => {
  const memory = nextMemory(null, 0, "good");
  const interval = nextIntervalDays(memory);
  const { states } = projectTopics([
    {
      kind: "read",
      at: at(1),
      id: "a",
      day: "2026-01-10",
      intervalBefore: null,
      elapsed: 0,
      grade: "good",
    },
    { kind: "postpone", at: at(2), id: "a", days: 3 },
  ]);
  const state = states.get("a");
  assert.equal(state?.due, addDays(addDays("2026-01-10", interval), 3));
  assert.equal(state?.intervalDays, interval + 3);
  assert.equal(state?.reps, 1);
  assert.equal(state?.stability, memory.stability);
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

test("point 事件重放时忽略", () => {
  const { states } = projectTopics([
    { kind: "point", at: at(1), id: "a", anchor: "第一句" },
    { kind: "point", at: at(2), id: "a", anchor: "第二句" },
  ]);
  assert.equal(states.size, 0);
});

test("没有 card 事件的评分不产生主题，也不产生卡片", () => {
  const { states, cards } = projectTopics([
    { kind: "grade", at: at(1), id: "a", grade: "good", elapsed: 4 },
  ]);
  assert.equal(states.size, 0);
  assert.equal(cards.size, 0);
});

test("正文不会被重放看见：只有 card 事件才是卡片", () => {
  const { cards } = projectTopics([
    {
      kind: "read",
      at: at(1),
      id: "a",
      day: "2026-01-10",
      intervalBefore: null,
    },
  ]);
  assert.equal(cards.size, 0);
});

test("一张卡评一次分，到期日按 FSRS 往后走", () => {
  const born = at(1);
  const graded = at(2);
  const events: Event[] = [
    {
      kind: "card",
      at: born,
      parent: "p",
      child: "c",
      cloze: "c1",
    },
    { kind: "grade", at: graded, id: "c", grade: "again", elapsed: 0 },
  ];
  const card = projectTopics(events).cards.get("c");
  const memory = nextMemory(null, 0, "again");
  const interval = nextIntervalDays(memory);
  assert.equal(card?.cloze, "c1");
  assert.equal(card?.parent, "p");
  assert.equal(card?.reps, 1);
  assert.equal(card?.intervalDays, interval);
  assert.equal(card?.due, addDays(dayKey(graded), interval));
  assert.ok(interval >= 1);
});

test("again 与 easy 的间隔不一样", () => {
  const again = nextIntervalDays(nextMemory(null, 0, "again"));
  const easy = nextIntervalDays(nextMemory(null, 0, "easy"));
  assert.notEqual(again, easy);
  assert.ok(easy > again);
});

test("show 与 flip 不改卡片到期日", () => {
  const { cards } = projectTopics([
    { kind: "card", at: at(1), parent: "p", child: "c", cloze: "c1" },
    { kind: "show", at: at(2), id: "c", day: "2026-01-10" },
    { kind: "flip", at: at(3), id: "c", day: "2026-01-10" },
  ]);
  assert.equal(cards.get("c")?.due, null);
  assert.equal(cards.get("c")?.reps, 0);
});

test("卡片不记入新鲜切片的出生表", () => {
  const { born } = projectTopics([
    { kind: "card", at: at(1), parent: "p", child: "c", cloze: "c1" },
  ]);
  assert.equal(born.has("c"), false);
});

test("了结卡片之后不再算未了结", () => {
  const { cards } = projectTopics([
    { kind: "card", at: at(1), parent: "p", child: "c", cloze: "c1" },
    { kind: "retire", at: at(2), id: "c" },
  ]);
  assert.equal(cards.get("c")?.retired, true);
});

test("重放结果与事件顺序无关，只与最后一条有关", () => {
  const events: Event[] = [
    { kind: "priority", at: at(1), id: "a", value: 80 },
    { kind: "priority", at: at(2), id: "a", value: 20 },
  ];
  assert.equal(projectTopics(events).states.get("a")?.priority, 20);
});

test("连续三次 again 成为顽固卡，一次 good 把连续计数归零", () => {
  const events: Event[] = [
    { kind: "card", at: at(1), parent: "p", child: "c", cloze: "c1" },
    { kind: "grade", at: at(2), id: "c", grade: "again", elapsed: 0 },
    { kind: "grade", at: at(3), id: "c", grade: "again", elapsed: 0 },
  ];
  assert.equal(projectTopics(events).cards.get("c")?.leech, false);
  assert.equal(projectTopics(events).cards.get("c")?.lapses, 2);
  events.push({
    kind: "grade",
    at: at(4),
    id: "c",
    grade: "again",
    elapsed: 0,
  });
  assert.equal(projectTopics(events).cards.get("c")?.leech, true);
  events.push({
    kind: "grade",
    at: at(5),
    id: "c",
    grade: "good",
    elapsed: 1,
  });
  const cleared = projectTopics(events).cards.get("c");
  assert.equal(cleared?.lapses, 0);
  assert.equal(cleared?.leech, false);
});

test("没有事件的 id 不会出现在状态表里", () => {
  assert.equal(projectTopics([]).states.size, 0);
});

test("分诊的稍后不排队，丢弃是了结，再指派一条线不丢历史", () => {
  const first = projectTopics([
    {
      kind: "triage",
      at: at(1),
      id: "a",
      tier: "later",
      from: null,
    },
    {
      kind: "triage",
      at: at(2),
      id: "b",
      tier: "drop",
      from: null,
    },
    {
      kind: "triage",
      at: at(3),
      id: "c",
      tier: "now",
      from: "2026-12-09",
    },
    { kind: "strand", at: at(4), name: "甲", quota: 2 },
    { kind: "assign", at: at(5), id: "c", strand: "甲" },
    { kind: "assign", at: at(6), id: "c", strand: "乙" },
  ]);
  assert.equal(first.states.get("a")?.held, true);
  assert.equal(first.states.get("b")?.retired, true);
  assert.equal(first.states.get("c")?.lead, true);
  assert.equal(first.states.get("c")?.readableFrom, "2026-12-09");
  assert.equal(first.states.get("c")?.strand, "乙");
  assert.equal(first.strands.get("甲"), 2);
  assert.equal(first.strands.get("乙"), 1);
  const cleared = projectTopics([
    { kind: "assign", at: at(1), id: "c", strand: "甲" },
    { kind: "assign", at: at(2), id: "c", strand: "" },
  ]);
  assert.equal(cleared.states.get("c")?.strand, null);
});
