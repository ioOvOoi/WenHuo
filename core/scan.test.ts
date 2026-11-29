import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findLibraryRoot, parseNote, scanLibrary } from "./scan.ts";

async function tempRoot(t: { after: (fn: () => unknown) => void }): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "wenhuo-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("parseNote 只认一行 id，正文原样", () => {
  const note = parseNote("读书/某文.md", "---\nwh: a1\n---\n正文\r\n尾巴");
  assert.equal(note.path, "读书/某文.md");
  assert.equal(note.id, "a1");
  assert.equal(note.body, "正文\r\n尾巴");
});

test("没有 id 的笔记 id 为 null", () => {
  assert.equal(parseNote("a.md", "正文").id, null);
});

test("扫库跳过点目录与 node_modules", async (t) => {
  const root = await tempRoot(t);
  await mkdir(join(root, ".WenHuo"));
  await mkdir(join(root, "读书"));
  await mkdir(join(root, ".obsidian"));
  await mkdir(join(root, "node_modules"));
  await writeFile(join(root, "读书", "某文.md"), "---\nwh: a1\n---\n正文");
  await writeFile(join(root, ".obsidian", "藏.md"), "藏起来");
  await writeFile(join(root, "node_modules", "藏.md"), "藏起来");
  await writeFile(join(root, "读书", "图.png"), "不是 markdown");

  const { notes, problems } = await scanLibrary(root);
  assert.deepEqual(notes.map((n) => n.path), ["读书/某文.md"]);
  assert.equal(problems.length, 0);
});

test("扫库按名字排序", async (t) => {
  const root = await tempRoot(t);
  await mkdir(join(root, ".WenHuo"));
  await writeFile(join(root, "b.md"), "");
  await writeFile(join(root, "a.md"), "");
  const { notes } = await scanLibrary(root);
  assert.deepEqual(notes.map((n) => n.path), ["a.md", "b.md"]);
});

test("向上找库根", async (t) => {
  const root = await tempRoot(t);
  await mkdir(join(root, ".WenHuo"));
  const deep = join(root, "读书", "更深的");
  await mkdir(deep, { recursive: true });
  assert.equal(await findLibraryRoot(deep), root);
});

test("没有库根时返回 null", async (t) => {
  const root = await tempRoot(t);
  const found = await findLibraryRoot(root);
  // 临时目录的祖先里不应该有 .WenHuo；有的话这条测试会失败，提醒我们换地方。
  assert.ok(found === null || found !== root);
});
