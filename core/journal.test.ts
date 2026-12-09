import assert from "node:assert/strict";
import test from "node:test";
import {
  assertOrdered,
  fileFor,
  groupByFile,
  READLOG,
  REVLOG,
  type Event,
} from "./journal.ts";

const read: Event = {
  kind: "read",
  at: 2,
  id: "a",
  day: "2026-01-10",
  intervalBefore: null,
};
const extract: Event = { kind: "extract", at: 3, parent: "a", child: "b" };
const grade: Event = {
  kind: "grade",
  at: 4,
  id: "b",
  grade: "good",
  elapsed: 4,
};
const retire: Event = { kind: "retire", at: 5, id: "a" };

test("评分进 revlog，其余进 readlog", () => {
  assert.equal(fileFor(grade), REVLOG);
  assert.equal(fileFor(read), READLOG);
  assert.equal(fileFor(extract), READLOG);
  assert.equal(fileFor(retire), READLOG);
  assert.equal(
    fileFor({ kind: "card", at: 6, parent: "a", child: "c", cloze: "c1" }),
    READLOG
  );
  assert.equal(
    fileFor({ kind: "show", at: 7, id: "c", day: "2026-01-10" }),
    READLOG
  );
  assert.equal(
    fileFor({ kind: "flip", at: 8, id: "c", day: "2026-01-10" }),
    READLOG
  );
});

test("按文件分组", () => {
  const groups = groupByFile([read, extract, grade, retire]);
  assert.equal(groups.get(READLOG)?.length, 3);
  assert.equal(groups.get(REVLOG)?.length, 1);
});

test("时间必须递增", () => {
  assert.doesNotThrow(() => assertOrdered([read, extract, grade, retire]));
  assert.throws(() => assertOrdered([extract, read]), /事件时间倒退/);
});

test("时间可以相等（同一毫秒的两条事件）", () => {
  assert.doesNotThrow(() => assertOrdered([read, { ...retire, at: 2 }]));
});

test("缺时间立刻报错", () => {
  assert.throws(
    () => assertOrdered([{ kind: "retire", id: "a" } as unknown as Event]),
    /事件缺少时间：retire/
  );
});

test("没有任何事件带路径", () => {
  assert.equal("path" in read, false);
  assert.equal("path" in extract, false);
  assert.equal("path" in retire, false);
});
