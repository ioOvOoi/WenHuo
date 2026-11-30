import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseNdjson,
  parseNdjsonLenient,
  serializeLog,
  stringifyEntry,
} from "./log.ts";

test("跳过空行与尾部换行", () => {
  const text = '{"a":1}\n\n{"a":2}\n';
  assert.deepEqual(parseNdjson<{ a: number }>(text, "test"), [
    { a: 1 },
    { a: 2 },
  ]);
});

test("严格模式拒绝坏行，错误带文件名与行号", () => {
  const text = '{"a":1}\n不是 JSON\n{"a":3}\n';
  assert.throws(
    () => parseNdjson(text, "revlog.ndjson"),
    /revlog\.ndjson:2 不是合法 JSON/
  );
});

test("末尾半行只丢这一行", () => {
  const parsed = parseNdjsonLenient<{ a: number }>('{"a":1}\n{"a":');
  assert.deepEqual(parsed.records, [{ a: 1 }]);
  assert.equal(parsed.bad.length, 1);
  assert.equal(parsed.bad[0]?.line, 2);
  assert.equal(parsed.bad[0]?.text, '{"a":');
  assert.equal(parsed.bad[0]?.trailing, true);
  assert.equal(parsed.bad[0]?.followed, false);
});

test("中间坏行之后的记录仍在", () => {
  const parsed = parseNdjsonLenient<{ a: number }>(
    '{"a":1}\n不是 JSON\n{"a":3}\n'
  );
  assert.deepEqual(parsed.records, [{ a: 1 }, { a: 3 }]);
  assert.equal(parsed.bad.length, 1);
  assert.equal(parsed.bad[0]?.line, 2);
  assert.equal(parsed.bad[0]?.trailing, false);
  assert.equal(parsed.bad[0]?.followed, true);
});

test("写出的一行以换行结尾", () => {
  assert.equal(stringifyEntry({ a: 1 }), '{"a":1}\n');
});

test("序列化后能原样读回", () => {
  const entries = [{ a: 1 }, { b: [2, 3] }];
  assert.deepEqual(parseNdjson(serializeLog(entries), "test"), entries);
});
