import assert from "node:assert/strict";
import test from "node:test";
import { projectTopics } from "./project.ts";

test("新切片继承当时的分诊，不继承线", () => {
  const { states } = projectTopics([
    { kind: "triage", at: 1, id: "p", tier: "later", from: null },
    { kind: "assign", at: 2, id: "p", strand: "长文" },
    { kind: "extract", at: 3, parent: "p", child: "c" },
  ]);
  const child = states.get("c");
  assert.equal(child?.held, true);
  assert.equal(child?.parent, "p");
  assert.equal(child?.strand, null);
});

test("丢弃之后再分诊不会回来，召回才会", () => {
  const stuck = projectTopics([
    { kind: "triage", at: 1, id: "p", tier: "drop", from: null },
    { kind: "triage", at: 2, id: "p", tier: "today", from: "2026-12-10" },
  ]);
  assert.equal(stuck.states.get("p")?.retired, true);
  const back = projectTopics([
    { kind: "triage", at: 1, id: "p", tier: "drop", from: null },
    { kind: "remember", at: 2, id: "p", from: "2026-12-10" },
  ]);
  assert.equal(back.states.get("p")?.retired, false);
  assert.equal(back.states.get("p")?.held, false);
});

test("忘记清掉卡片记忆，id 还在", () => {
  const { cards } = projectTopics([
    { kind: "card", at: 1, parent: "p", child: "k", cloze: "c1" },
    { kind: "grade", at: 2, id: "k", grade: "good", elapsed: 0 },
    { kind: "forget", at: 3, id: "k" },
  ]);
  const card = cards.get("k");
  assert.equal(card?.reps, 0);
  assert.equal(card?.stability, null);
  assert.equal(card?.due, null);
  assert.equal(card?.cloze, "c1");
});
