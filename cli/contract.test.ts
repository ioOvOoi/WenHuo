/**
 * 契约表与分发必须一致。手删 COMMANDS 里任一命令名，这条就红。
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMANDS } from "./contract.ts";
import { DISPATCH } from "./run.ts";

test("分发的命令名与契约表一致，少一个多一个都红", () => {
  assert.deepEqual(Object.keys(DISPATCH).sort(), [...COMMANDS].sort());
});
