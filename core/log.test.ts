import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNdjson, serializeLog, stringifyEntry } from "./log.ts";

test("跳过空行与尾部换行", () => {
  const text = '{"a":1}\n\n{"a":2}\n';
  assert.deepEqual(parseNdjson<{ a: number }>(text, "test"), [
    { a: 1 },
    { a: 2 },
  ]);
});

test("坏行报出文件名与行号，不静默丢弃", () => {
  const text = '{"a":1}\n不是 JSON\n{"a":3}\n';
  assert.throws(
    () => parseNdjson(text, "revlog.ndjson"),
    /revlog\.ndjson:2 不是合法 JSON/
  );
});

test("半个对象也要报错", () => {
  assert.throws(() => parseNdjson('{"a":1', "x.ndjson"), /x\.ndjson:1/);
});

test("写出的一行以换行结尾", () => {
  assert.equal(stringifyEntry({ a: 1 }), '{"a":1}\n');
});

test("序列化后能原样读回", () => {
  const entries = [{ a: 1 }, { b: [2, 3] }];
  assert.deepEqual(parseNdjson(serializeLog(entries), "test"), entries);
});
