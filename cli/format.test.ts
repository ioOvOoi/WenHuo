/**
 * 终端呈现：有颜色时高亮转反显，无颜色时原样，代码里的 == 不动，按宽度折行。
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { renderBody, useColor } from "./format.ts";

test("高亮转反显，去掉 ==", () => {
  const shown = renderBody("这句 ==要记== 的话。", { width: 80, color: true });
  assert.equal(shown, "这句 \u001B[7m要记\u001B[0m 的话。");
});

test("关掉颜色时正文原样，== 留着", () => {
  const shown = renderBody("这句 ==要记== 的话。", { width: 80, color: false });
  assert.equal(shown, "这句 ==要记== 的话。");
});

test("行内代码里的 == 原样留下，两段不会配成一对", () => {
  const source = "`src == dst`，以及 `Blend == One`";
  assert.equal(renderBody(source, { width: 80, color: false }), source);
  const colored = renderBody(source, { width: 80, color: true });
  assert.equal(colored, source);
  assert.equal(colored.includes("\u001B"), false);
});

test("同一行的行内代码不影响真高亮的底色", () => {
  const source = "`a == b` 与 ==真正要高亮的一句== 不一样";
  assert.equal(renderBody(source, { width: 80, color: false }), source);
  assert.equal(
    renderBody(source, { width: 80, color: true }),
    "`a == b` 与 \u001B[7m真正要高亮的一句\u001B[0m 不一样"
  );
});

test("代码围栏里的 == 不动，也不折行", () => {
  const source = [
    "```",
    "a == b == c",
    `${"x".repeat(40)}${"y".repeat(40)}`,
    "```",
  ].join("\n");
  const shown = renderBody(source, { width: 20, color: true });
  assert.equal(shown, source);
});

test("按显示宽度折行，中日韩算两格", () => {
  const shown = renderBody("一二三四五六七八九十".repeat(3), {
    width: 10,
    color: false,
  });
  const lines = shown.split("\n");
  assert.equal(
    lines.every((line) => [...line].length <= 5),
    true
  );
  assert.equal(lines.join(""), "一二三四五六七八九十".repeat(3));
});

test("折行不会切断反显", () => {
  const shown = renderBody(`==${"字".repeat(20)}==`, { width: 8, color: true });
  for (const line of shown.split("\n")) {
    const opened = (line.match(/\u001B\[7m/g) ?? []).length;
    const closed = (line.match(/\u001B\[0m/g) ?? []).length;
    assert.equal(opened, closed);
  }
});

test("连续空行折成一空行", () => {
  assert.equal(
    renderBody("甲\n\n\n\n乙\n", { width: 80, color: false }),
    "甲\n\n乙"
  );
});

test("非 TTY、NO_COLOR、TERM=dumb 都关颜色", () => {
  const saved = { noColor: process.env.NO_COLOR, term: process.env.TERM };
  try {
    delete process.env.NO_COLOR;
    process.env.TERM = "xterm-256color";
    assert.equal(useColor({ isTTY: true }), true);
    assert.equal(useColor({ isTTY: false }), false);
    process.env.NO_COLOR = "1";
    assert.equal(useColor({ isTTY: true }), false);
    delete process.env.NO_COLOR;
    process.env.TERM = "dumb";
    assert.equal(useColor({ isTTY: true }), false);
  } finally {
    if (saved.noColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = saved.noColor;
    if (saved.term === undefined) delete process.env.TERM;
    else process.env.TERM = saved.term;
  }
});
