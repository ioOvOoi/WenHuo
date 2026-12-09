import assert from "node:assert/strict";
import test from "node:test";
import {
  parseId,
  readProjection,
  splitLines,
  splitNote,
  writeId,
  writeProjection,
} from "./frontmatter.ts";

test("没有 frontmatter 时读不到 id", () => {
  assert.equal(parseId("只是一段正文\n"), null);
});

test("没有 frontmatter 时写入会在最前面加一个块", () => {
  assert.equal(
    writeId("正文\n", "3f2a9c81"),
    '---\nwh: "3f2a9c81"\n---\n正文\n'
  );
});

test("有 frontmatter 但没有 wh 时插到闭合围栏之前", () => {
  const text = "---\ntitle: 某文\n---\n正文\n";
  assert.equal(writeId(text, "a1"), '---\ntitle: 某文\nwh: "a1"\n---\n正文\n');
});

test("已有 wh 行时只替换那一行", () => {
  const text = '---\nwh: "old"\ntitle: 某文\n---\n正文\n';
  assert.equal(
    writeId(text, "new"),
    '---\nwh: "new"\ntitle: 某文\n---\n正文\n'
  );
});

test("id 一律加引号，避免被 YAML 读成数字", () => {
  const out = writeId("---\ntitle: 某文\n---\n正文\n", "12345678");
  assert.match(out, /wh: "12345678"/);
  assert.equal(parseId(out), "12345678");
});

test("读得到引号包起来的 id", () => {
  assert.equal(parseId('---\nwh: "a1"\n---\n'), "a1");
  assert.equal(parseId("---\nwh: 'b2'\n---\n"), "b2");
  // 裸写的旧文件仍要读得出来
  assert.equal(parseId("---\nwh: a1\n---\n"), "a1");
  assert.equal(parseId("---\nwh:\n---\n"), null);
});

test("写回保留 CRLF", () => {
  const text = "---\r\ntitle: 某文\r\n---\r\n正文\r\n";
  const out = writeId(text, "a1");
  assert.equal(out, '---\r\ntitle: 某文\r\nwh: "a1"\r\n---\r\n正文\r\n');
});

test("写回保留 BOM", () => {
  const out = writeId("\uFEFF正文\n", "a1");
  assert.equal(out, '\uFEFF---\nwh: "a1"\n---\n正文\n');
  assert.equal(parseId(out), "a1");
});

test("除了 wh 那一行，其余字节逐字相同", () => {
  const text = "---\ntitle: 某文\n---\n正文有  空格\t与制表符\n第二行\r\n";
  assert.equal(writeId(text, "a1").replace('\nwh: "a1"', ""), text);
});

test("替换已有行时不动别的字节", () => {
  const text = '---\r\nwh: "old"\r\nkeep: 1\r\n---\r\n正文\r\n';
  assert.equal(
    writeId(text, "new"),
    '---\r\nwh: "new"\r\nkeep: 1\r\n---\r\n正文\r\n'
  );
});

test("splitNote 不动正文的字节", () => {
  assert.equal(
    splitNote('---\nwh: "a1"\n---\r\n正文\r\n尾巴').body,
    "正文\r\n尾巴"
  );
  assert.equal(splitNote("没有 frontmatter").body, "没有 frontmatter");
});

test("没有闭合围栏时整篇当正文", () => {
  const text = '---\nwh: "a1"\n正文还在继续\n';
  assert.equal(parseId(text), null);
  assert.equal(splitNote(text).frontmatter, null);
  assert.equal(splitNote(text).body, text);
});

test("投影写入 wh-due 与 wh-priority，值相同则原样返回", () => {
  const text = '---\r\nwh: "a1"\r\n---\r\n正文\r\n';
  const once = writeProjection(text, { due: "2026-12-14", priority: 40 });
  assert.equal(
    once,
    '---\r\nwh: "a1"\r\nwh-due: 2026-12-14\r\nwh-priority: 40\r\n---\r\n正文\r\n'
  );
  assert.equal(
    writeProjection(once, { due: "2026-12-14", priority: 40 }),
    once
  );
  assert.equal(readProjection(once).due, "2026-12-14");
  assert.equal(readProjection(once).priority, 40);
});

test("到期日被删掉时只去掉那一行，BOM 与其余字节保留", () => {
  const text = '\uFEFF---\nwh: "a1"\nwh-due: 2026-12-14\nkeep: 1\n---\n正文\n';
  const out = writeProjection(text, { due: null });
  assert.equal(out, '\uFEFF---\nwh: "a1"\nkeep: 1\n---\n正文\n');
  assert.equal(out.includes("stability"), false);
  assert.equal(
    readProjection('\uFEFF---\nwh-due: "2026-12-14"\n---\n').due,
    "2026-12-14"
  );
});

test("缺省优先级不因为没写过就造一行", () => {
  const text = '---\nwh: "a1"\n---\n正文\n';
  assert.equal(readProjection(text).hasPriority, false);
  assert.equal(writeProjection(text, {}), text);
});

test("splitLines 保留行尾符", () => {
  const lines = splitLines("a\r\nb\nc");
  assert.deepEqual(
    lines.map((line) => [line.text, line.eol]),
    [
      ["a", "\r\n"],
      ["b", "\n"],
      ["c", ""],
    ]
  );
});
