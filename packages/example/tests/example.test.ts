import assert from "node:assert/strict";
import { test } from "node:test";

import { hello } from "../index.ts";

test("hello 通过入口调用内部实现", () => {
  assert.equal(hello("文火"), "你好，文火");
});
