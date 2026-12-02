import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findReadPoint,
  MarkerError,
  normalizeQuoted,
  parseClozes,
  parseHighlights,
  READ_POINT,
  renderCloze,
  stripMarks,
  writeReadPoint,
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

test("行内代码里的 == 不算高亮", () => {
  // 真实形状：比较运算跨了两行，被 HIGHLIGHT 配成一对。
  const text =
    "- `blendEnable_ == false` → `ONE / ZERO`（覆盖）\n" +
    "- `blendEnable_ == true` → `SRC_ALPHA / ONE_MINUS_SRC_ALPHA`（标准 over）\n";
  assert.deepEqual(parseHighlights(text), []);
});

test("高亮里带行内代码仍然算高亮", () => {
  const text = "==见 `foo` 函数==";
  assert.deepEqual(
    parseHighlights(text).map((mark) => mark.text),
    ["见 `foo` 函数"]
  );
});

test("同一行的行内代码不影响真高亮", () => {
  const text = "`a == b` 与 ==真正要高亮的一句== 不一样";
  assert.deepEqual(
    parseHighlights(text).map((mark) => mark.text),
    ["真正要高亮的一句"]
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

test("没有阅读点时返回 null", () => {
  assert.equal(findReadPoint("正文。\n"), null);
});

test("偏移能切回阅读点那一行", () => {
  const text = "甲\n<!-- wh-point -->\n乙\n";
  const mark = findReadPoint(text);
  assert.ok(mark);
  assert.equal(text.slice(mark.start, mark.end), "<!-- wh-point -->\n");
});

test("多行阅读点认最后一行", () => {
  const text = "<!-- wh-point -->\n中\n<!-- wh-point -->\n";
  const mark = findReadPoint(text);
  assert.ok(mark);
  assert.ok(mark.start > 0);
  assert.equal(text.slice(mark.start, mark.end), "<!-- wh-point -->\n");
});

test("代码围栏里的阅读点不算", () => {
  const text = "```\n<!-- wh-point -->\n```\n正文\n<!-- wh-point -->\n";
  const mark = findReadPoint(text);
  assert.ok(mark);
  assert.equal(text.slice(0, mark.start).includes("正文"), true);
});

test("写入默认追到末尾，保留 CRLF", () => {
  assert.equal(
    writeReadPoint("甲\r\n乙\r\n"),
    "甲\r\n乙\r\n<!-- wh-point -->\r\n"
  );
});

test("写入保留 BOM，再找仍能对上偏移", () => {
  const next = writeReadPoint("\uFEFF甲\n");
  assert.equal(next, "\uFEFF甲\n<!-- wh-point -->\n");
  const mark = findReadPoint(next);
  assert.ok(mark);
  assert.equal(next.slice(mark.start, mark.end), `${READ_POINT}\n`);
});

test("再写一次仍然只有一行，且落在末尾", () => {
  const once = writeReadPoint("<!-- wh-point -->\n甲\n乙\n");
  assert.equal(once, "甲\n乙\n<!-- wh-point -->\n");
  assert.equal(writeReadPoint(once), once);
});

test("围栏里的那一行留着，外面的收成一行", () => {
  const text = "```\n<!-- wh-point -->\n```\n<!-- wh-point -->\n甲\n";
  assert.equal(
    writeReadPoint(text),
    "```\n<!-- wh-point -->\n```\n甲\n<!-- wh-point -->\n"
  );
});

test("纯 CR 行尾也保留", () => {
  assert.equal(writeReadPoint("甲\r乙\r"), "甲\r乙\r<!-- wh-point -->\r");
});

test("末尾围栏未闭合时报错，不写这一行", () => {
  assert.throws(() => writeReadPoint("```\n甲\n"), MarkerError);
});

test("位置落在代码围栏里时报错，不写这一行", () => {
  assert.throws(
    () => writeReadPoint("甲\n```\n乙\n```\n丙\n", 5),
    /阅读点不能记在代码围栏里/
  );
});

test("给了位置就插在那一行之前", () => {
  const text = "甲\n乙\n丙\n";
  assert.equal(
    writeReadPoint(text, text.indexOf("丙")),
    "甲\n乙\n<!-- wh-point -->\n丙\n"
  );
});

test("位置越界时夹在文件两端", () => {
  assert.equal(writeReadPoint("甲\n", -5), "<!-- wh-point -->\n甲\n");
  assert.equal(writeReadPoint("甲\n", 999), "甲\n<!-- wh-point -->\n");
});

test("空文件只写这一行", () => {
  assert.equal(writeReadPoint(""), "<!-- wh-point -->\n");
});
