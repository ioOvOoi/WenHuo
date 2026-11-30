import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeQuoted,
  parseClozes,
  parseHighlights,
  renderCloze,
  stripMarks,
} from "./markers.ts";

const SAMPLE =
  "间隔效应指的是 ==分散学习== 比 {{c1::集中学习}} 记得更牢。另见 {{c2::测试效应}}。";

test("一篇切片里取出两处挖空，按顺序", () => {
  const marks = parseClozes(SAMPLE);
  assert.equal(marks.length, 2);
  assert.equal(marks[0]?.marker, "c1");
  assert.equal(marks[0]?.text, "集中学习");
  assert.equal(marks[1]?.marker, "c2");
  assert.equal(marks[1]?.text, "测试效应");
});

test("偏移能切回原文", () => {
  const [first] = parseClozes(SAMPLE);
  assert.ok(first);
  assert.equal(SAMPLE.slice(first.start, first.end), "{{c1::集中学习}}");
});

test("高亮不生成卡片", () => {
  assert.equal(parseClozes("只是 ==重点== 而已").length, 0);
  const marks = parseHighlights(SAMPLE);
  assert.equal(marks.length, 1);
  assert.equal(marks[0]?.text, "分散学习");
});

test("代码围栏里的 == 不算高亮", () => {
  const text =
    "正文 ==要切的==。\n\n```md\n配置写 ==不是切片== 就行\n```\n\n结尾 ==再切一句==。";
  const marks = parseHighlights(text);
  assert.deepEqual(
    marks.map((mark) => mark.text),
    ["要切的", "再切一句"]
  );
});

test("未闭合的代码围栏一直遮到文件尾", () => {
  const text = "==切这句==\n\n```\n==围栏里的==\n";
  assert.deepEqual(
    parseHighlights(text).map((mark) => mark.text),
    ["切这句"]
  );
});

test("多行高亮整段取出", () => {
  const text = "==第一行\n第二行==";
  assert.deepEqual(
    parseHighlights(text).map((mark) => mark.text),
    ["第一行\n第二行"]
  );
});

test("编号重复抛错，不会静默覆盖", () => {
  assert.throws(
    () => parseClozes("{{c1::甲}} 和 {{c1::乙}}"),
    /挖空编号重复：c1/
  );
});

test("未闭合抛错", () => {
  assert.throws(() => parseClozes("前面 {{c1::没有收尾"), /挖空标记未闭合：c1/);
});

test("嵌套抛错", () => {
  assert.throws(() => parseClozes("{{c1::外 {{c2::内}}}}"), /不能嵌套/);
});

test("空内容抛错", () => {
  assert.throws(() => parseClozes("{{c1::}}"), /挖空内容为空：c1/);
});

test("没有标记的正文返回空数组", () => {
  assert.deepEqual(parseClozes("一片朴素的文字。"), []);
});

test("多行标记也能取到", () => {
  const marks = parseClozes("{{c1::第一行\n第二行}}");
  assert.equal(marks[0]?.text, "第一行\n第二行");
});

test("renderCloze 遮住目标，其余露出答案", () => {
  const shown = renderCloze(SAMPLE, "c1");
  assert.ok(shown.includes("分散学习"));
  assert.ok(shown.includes("[…]"));
  assert.ok(shown.includes("测试效应"));
});

test("stripMarks 去掉全部标记只留文字", () => {
  assert.equal(
    stripMarks("指的是 ==分散学习== 比 {{c1::集中学习}} 更牢。"),
    "指的是 分散学习 比 集中学习 更牢。"
  );
});

test("normalizeQuoted 给每一行加引用前缀", () => {
  assert.equal(
    normalizeQuoted("第一行\n第二行\n第三行"),
    "> 第一行\n> 第二行\n> 第三行"
  );
});

test("normalizeQuoted 保留行内缩进", () => {
  assert.equal(normalizeQuoted("  缩进一行"), ">   缩进一行");
});
