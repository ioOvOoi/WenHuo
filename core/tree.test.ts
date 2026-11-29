import assert from "node:assert/strict";
import test from "node:test";
import { childrenOf, pathToRoot, promotionFor, validateTree } from "./tree.ts";
import { initialState, type TopicState } from "./types.ts";

function st(id: string, parent: string | null = null): TopicState {
  return { ...initialState(id), parent };
}

function states(...list: TopicState[]): Map<string, TopicState> {
  return new Map(list.map((s) => [s.id, s]));
}

test("父链走到最上层", () => {
  const map = states(st("a"), st("b", "a"), st("c", "b"));
  assert.deepEqual(pathToRoot(map, "c").map((s) => s.id), ["c", "b", "a"]);
  assert.deepEqual(pathToRoot(map, "a").map((s) => s.id), ["a"]);
});

test("缺父抛错", () => {
  assert.throws(() => pathToRoot(states(st("b", "gone")), "b"), /父条目不存在：gone/);
});

test("成环抛错", () => {
  assert.throws(() => pathToRoot(states(st("a", "b"), st("b", "a")), "a"), /父链存在环/);
});

test("已知 id 不存在时抛错", () => {
  assert.throws(() => pathToRoot(states(), "nope"), /条目标识不存在：nope/);
});

test("直接子条目", () => {
  const map = states(st("a"), st("b", "a"), st("c", "a"), st("d", "b"));
  assert.deepEqual(childrenOf(map, "a").map((s) => s.id).sort(), ["b", "c"]);
  assert.deepEqual(childrenOf(map, "b").map((s) => s.id), ["d"]);
});

test("validateTree 收集缺父，不抛错", () => {
  const problems = validateTree(states(st("a"), st("b", "gone")));
  assert.equal(problems.length, 1);
  assert.match(problems[0]?.message ?? "", /父条目不存在：gone/);
});

test("validateTree 收集环", () => {
  const problems = validateTree(states(st("a", "b"), st("b", "a")));
  assert.ok(problems.length >= 1);
  assert.match(problems.map((p) => p.message).join(" "), /父链存在环/);
});

test("健康的树没有问题", () => {
  assert.deepEqual(validateTree(states(st("a"), st("b", "a"), st("c", "b"))), []);
});

test("了结一片切片时，子条目升到祖父", () => {
  const map = states(st("a"), st("b", "a"), st("c", "b"));
  assert.deepEqual([...promotionFor(map, "b")], [["c", "a"]]);
});

test("了结文章时，子条目升成文章", () => {
  const map = states(st("a"), st("b", "a"));
  assert.deepEqual([...promotionFor(map, "a")], [["b", null]]);
});

test("没有子条目时提升表为空", () => {
  assert.equal(promotionFor(states(st("a")), "a").size, 0);
});

test("了结不存在的 id 时提升表为空", () => {
  assert.equal(promotionFor(states(), "nope").size, 0);
});
