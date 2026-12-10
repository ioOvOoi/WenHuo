/**
 * CLI 集成测试：在临时库里真的走一天。
 */

import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { addDays, dayKey } from "../core/day.ts";
import type { Event } from "../core/journal.ts";
import { parseNdjson } from "../core/log.ts";
import { projectTopics } from "../core/project.ts";
import { buildQueue } from "../core/queue.ts";
import { DEFAULT_QUOTA } from "../core/types.ts";
import { LATER_JSON_FIELDS } from "./contract.ts";
import { run } from "./run.ts";
import { setSink } from "./render.ts";

const CRLF_NOTE =
  "---\r\ntitle: 某文\r\n---\r\n\r\n# 某文\r\n\r\n第一段。==这句话要切开。==\r\n\r\n第二段。\r\n";

let root = "";
let printed: string[] = [];
const originalSink = (text: string) => process.stdout.write(text);

async function invoke(
  ...argv: string[]
): Promise<{ code: number; text: string }> {
  printed = [];
  const code = await run(argv);
  return { code, text: printed.join("") };
}

async function invokeCaptured(
  ...argv: string[]
): Promise<{ code: number; text: string; err: string }> {
  const errs: string[] = [];
  const write = process.stderr.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    errs.push(
      typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8")
    );
    return true;
  }) as typeof process.stderr.write;
  try {
    const result = await invoke(...argv);
    return { ...result, err: errs.join("") };
  } finally {
    process.stderr.write = write;
  }
}

before(async () => {
  root = await mkdtemp(join(tmpdir(), "wh-cli-"));
  process.chdir(root);
  setSink((text) => printed.push(text));
});

after(async () => {
  setSink(originalSink);
  process.chdir(tmpdir());
  await rm(root, { recursive: true, force: true });
});

beforeEach(async () => {
  await rm(join(root, ".WenHuo"), { recursive: true, force: true });
  await rm(join(root, "sub"), { recursive: true, force: true });
  await mkdir(join(root, "sub"), { recursive: true });
  await writeFile(join(root, "sub", "某文.md"), CRLF_NOTE, "utf8");
  await writeFile(
    join(root, "sub", "随笔.md"),
    "没有 frontmatter 的笔记。\n",
    "utf8"
  );
});

test("init 建两个空流水", async () => {
  const { code } = await invoke("init");
  assert.equal(code, 0);
  const files = await readdir(join(root, ".WenHuo"));
  assert.deepEqual(files.sort(), ["readlog.ndjson", "revlog.ndjson"]);
});

test("init --root 建到指定目录，当前目录不出现 .WenHuo", async () => {
  const target = await mkdtemp(join(tmpdir(), "wh-init-root-"));
  try {
    const { code } = await invoke("init", "--root", target);
    assert.equal(code, 0);
    const files = await readdir(join(target, ".WenHuo"));
    assert.deepEqual(files.sort(), ["readlog.ndjson", "revlog.ndjson"]);
    await assert.rejects(() => readdir(join(root, ".WenHuo")));
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test("queue 把未认领的笔记当文章", async () => {
  await invoke("init");
  const { code, text } = await invoke("queue", "--json");
  assert.equal(code, 0);
  const parsed = JSON.parse(text);
  assert.equal(parsed.entries.length, 2);
  assert.deepEqual(
    parsed.entries.map(
      (entry: { path: string; category: string; id: string | null }) => [
        entry.path,
        entry.category,
        entry.id,
      ]
    ),
    [
      ["sub/某文.md", "article", null],
      ["sub/随笔.md", "article", null],
    ]
  );
});

test("read 写一行 id，保 CRLF，并把正文打出来", async () => {
  await invoke("init");
  const { code, text } = await invoke("read", "sub/某文.md");
  assert.equal(code, 0);
  assert.match(text, /第一段。==这句话要切开。==/);

  const after = await readFile(join(root, "sub", "某文.md"), "utf8");
  assert.match(after, /\r\nwh: "[0-9a-f]{8}"\r\n/);
  assert.match(after, /\r\nwh-due: \d{4}-\d{2}-\d{2}\r\n/);
  assert.equal(after.includes("wh-priority"), false);
  assert.equal(after.includes("stability"), false);
  const withoutState = after
    .replace(/\r\nwh: "[0-9a-f]{8}"/, "")
    .replace(/\r\nwh-due: \d{4}-\d{2}-\d{2}/, "");
  assert.equal(withoutState, CRLF_NOTE);
});

test("read 不吃行内代码里的 ==", async () => {
  await invoke("init");
  await writeFile(
    join(root, "sub", "着色.md"),
    "# 着色\n\n`src == dst`，以及 `Blend == One`\n\n```\nkeep == both ==\n```\n",
    "utf8"
  );
  const { code, text } = await invoke("read", "sub/着色.md");
  assert.equal(code, 0);
  assert.match(text, /`src == dst`，以及 `Blend == One`/);
  assert.match(text, /keep == both ==/);
});

test("point 在正文末尾写一行注释，再跑一次仍只有一行，并保 CRLF", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  const first = await invoke("point", "sub/某文.md");
  assert.equal(first.code, 0);
  const after = await readFile(join(root, "sub", "某文.md"), "utf8");
  assert.equal(after.endsWith("<!-- wh-point -->\r\n"), true);
  assert.equal(after.split("<!-- wh-point -->").length - 1, 1);
  assert.equal(after.replace(/\r\n/g, "").includes("\n"), false);

  const second = await invoke("point", "sub/某文.md");
  assert.equal(second.code, 0);
  const again = await readFile(join(root, "sub", "某文.md"), "utf8");
  assert.equal(again, after);
});

test("point 多给一个参数就报错，不写文件", async () => {
  await invoke("init");
  const before = await readFile(join(root, "sub", "某文.md"), "utf8");
  const { code, err } = await invokeCaptured("point", "sub/某文.md", "旧锚点");
  assert.equal(code, 1);
  assert.match(err, /只收笔记路径/);
  const after = await readFile(join(root, "sub", "某文.md"), "utf8");
  assert.equal(after, before);
});

test("point --at 把标记插在指定行之前，并回报落在第几行", async () => {
  await invoke("init");
  const { text } = await invoke("point", "sub/某文.md", "--at", "6", "--json");
  const body = JSON.parse(text) as { line: number; path: string };
  assert.equal(body.path, "sub/某文.md");
  // 行号按文件算，frontmatter 也算进去。
  assert.equal(body.line, 6);
  const after = await readFile(join(root, "sub", "某文.md"), "utf8");
  assert.equal(
    after,
    CRLF_NOTE.replace(
      "\r\n\r\n第一段。",
      "\r\n<!-- wh-point -->\r\n\r\n第一段。"
    )
  );
});

test("point --at 落在 frontmatter 里就报错，不写文件", async () => {
  await invoke("init");
  const before = await readFile(join(root, "sub", "某文.md"), "utf8");
  const { code, err } = await invokeCaptured(
    "point",
    "sub/某文.md",
    "--at",
    "2"
  );
  assert.equal(code, 1);
  assert.match(err, /只能记在正文里/);
  const after = await readFile(join(root, "sub", "某文.md"), "utf8");
  assert.equal(after, before);
});

test("point --at 落在代码围栏里就报错，不写文件", async () => {
  await invoke("init");
  const note =
    "---\ntitle: 围栏\n---\n\n正文。\n\n```ts\nconst a = 1;\n```\n\n结尾。\n";
  const file = join(root, "sub", "围栏.md");
  await writeFile(file, note, "utf8");
  // 围栏内那一行：第 8 行是 `const a = 1;`。
  const { code, err } = await invokeCaptured(
    "point",
    "sub/围栏.md",
    "--at",
    "8"
  );
  assert.equal(code, 1);
  assert.match(err, /围栏/);
  const after = await readFile(file, "utf8");
  assert.equal(after, note);
});

test("point --at 越界时报错，不写文件", async () => {
  await invoke("init");
  const before = await readFile(join(root, "sub", "某文.md"), "utf8");
  const { code, err } = await invokeCaptured(
    "point",
    "sub/某文.md",
    "--at",
    "999"
  );
  assert.equal(code, 1);
  assert.match(err, /行号取 1 到/);
  const after = await readFile(join(root, "sub", "某文.md"), "utf8");
  assert.equal(after, before);
});

test("point --at 不是正整数就报错", async () => {
  await invoke("init");
  const { code, err } = await invokeCaptured(
    "point",
    "sub/某文.md",
    "--at",
    "0"
  );
  assert.equal(code, 1);
  assert.match(err, /从 1 开始的行号/);
});

test("有阅读点时，read 从那一行之后开始打", async () => {
  await invoke("init");
  const file = join(root, "sub", "某文.md");
  await writeFile(
    file,
    CRLF_NOTE.replace(
      "\r\n\r\n第二段。",
      "\r\n\r\n<!-- wh-point -->\r\n\r\n第二段。"
    ),
    "utf8"
  );

  const { code, text } = await invoke("read", "sub/某文.md");
  assert.equal(code, 0);
  assert.match(text, /第二段。/);
  assert.equal(text.includes("第一段。"), false);
  assert.equal(text.includes("wh-point"), false);
});

test("读过的今天不再进队列", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  const { text } = await invoke("queue", "--json");
  const parsed = JSON.parse(text);
  assert.deepEqual(
    parsed.entries.map((entry: { path: string }) => entry.path),
    ["sub/随笔.md"]
  );
});

test("流水一行一条，没有空行", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  const log = await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8");
  assert.ok(log.endsWith("\n"));
  const lines = log.split("\n").filter((line) => line !== "");
  assert.equal(lines.length, 1);
  for (const line of lines) JSON.parse(line);
});

test("extract 把高亮切成切片，带引用与来源", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  const { code, text } = await invoke("extract", "sub/某文.md", "--json");
  assert.equal(code, 0);
  const parsed = JSON.parse(text);
  assert.equal(parsed.created.length, 1);
  const slice = await readFile(join(root, parsed.created[0]), "utf8");
  assert.match(
    slice,
    /^---\nwh: "[0-9a-f]{8}"\n---\n\n> 这句话要切开。\n\n标题：某文\n出处：某文\n来源：\[\[某文\]\]\n$/
  );
});

test("extract 重复跑不重复切", async () => {
  await invoke("init");
  await invoke("extract", "sub/某文.md");
  const { text } = await invoke("extract", "sub/某文.md", "--json");
  const parsed = JSON.parse(text);
  assert.deepEqual(parsed.created, []);
  assert.equal(parsed.skipped, 1);
});

test("跨三行的高亮再跑一次不重复切", async () => {
  await writeFile(
    join(root, "sub", "某文.md"),
    "# 某文\n\n==第一行\n第二行\n第三行==\n",
    "utf8"
  );
  await invoke("init");
  const first = JSON.parse(
    (await invoke("extract", "sub/某文.md", "--json")).text
  );
  assert.equal(first.created.length, 1);
  const slice = await readFile(join(root, first.created[0]), "utf8");
  assert.match(slice, /> 第一行\n> 第二行\n> 第三行/);
  const second = JSON.parse(
    (await invoke("extract", "sub/某文.md", "--json")).text
  );
  assert.deepEqual(second.created, []);
  assert.equal(second.skipped, 1);

  const human = await invoke("extract", "sub/某文.md");
  assert.match(human.text, /都切过了/);
});

test("带缩进的多行高亮两轮判重认得出来", async () => {
  await writeFile(
    join(root, "sub", "某文.md"),
    "# 某文\n\n==第一行\n  缩进第二行==\n",
    "utf8"
  );
  await invoke("init");
  const first = JSON.parse(
    (await invoke("extract", "sub/某文.md", "--json")).text
  );
  assert.equal(first.created.length, 1);
  assert.equal(first.skipped, 0);
  const slice = await readFile(join(root, first.created[0]), "utf8");
  assert.match(slice, /> 第一行\n>   缩进第二行/);
  const second = JSON.parse(
    (await invoke("extract", "sub/某文.md", "--json")).text
  );
  assert.deepEqual(second.created, []);
  assert.equal(second.skipped, 1);
});

test("切片继承父条目的优先级，出生后父条目改了也不跟着变", async () => {
  await invoke("init");
  await invoke("priority", "sub/某文.md", "10");
  const first = JSON.parse(
    (await invoke("extract", "sub/某文.md", "--json")).text
  );
  assert.equal(first.created.length, 1);
  await invoke("priority", "sub/某文.md", "80");
  const log = await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8");
  const events = parseNdjson<Event>(log, "readlog.ndjson");
  const states = projectTopics(events).states;
  const parentId = events.find((event) => event.kind === "priority")?.id;
  const childId = events.find((event) => event.kind === "extract")?.child;
  assert.ok(parentId);
  assert.ok(childId);
  assert.equal(states.get(parentId)?.priority, 80);
  assert.equal(states.get(childId)?.priority, 10);

  // 明天它真的按 10 排队：走队列本身，不是只看重放结果。
  const slicePath = first.created[0] as string;
  const tomorrow = dayKey(Date.now() + 86_400_000);
  const queue = buildQueue({
    notes: [{ path: slicePath, id: childId, body: "" }],
    states,
    today: tomorrow,
    quota: DEFAULT_QUOTA,
  });
  assert.equal(queue.entries[0]?.priority, 10);
});

test("extract --dry-run 不写盘、不认领", async () => {
  await invoke("init");
  const notePath = join(root, "sub", "某文.md");
  const logPath = join(root, ".WenHuo", "readlog.ndjson");
  const before = await readFile(notePath, "utf8");
  const logBefore = await readFile(logPath, "utf8");
  assert.equal(before.includes("wh:"), false);

  const shown = await invoke("extract", "sub/某文.md", "--dry-run");
  assert.equal(shown.code, 0);
  assert.match(shown.text, /将要切 1 片（未写入）/);
  assert.equal(await readFile(notePath, "utf8"), before);
  assert.equal(await readFile(logPath, "utf8"), logBefore);

  const { text } = await invoke(
    "extract",
    "sub/某文.md",
    "--dry-run",
    "--json"
  );
  const parsed = JSON.parse(text);
  assert.equal(parsed.created.length, 1);
  assert.equal(parsed.dryRun, true);
  assert.equal(parsed.parent, null);
  assert.equal(await readFile(notePath, "utf8"), before);
  assert.equal(await readFile(logPath, "utf8"), logBefore);
  const files = await readdir(join(root, "sub"), { recursive: true });
  assert.equal(
    files.some((name) => String(name).includes("切片-")),
    false
  );
});

test("extract --dry-run 已认领的笔记不改文件", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  const notePath = join(root, "sub", "某文.md");
  const logPath = join(root, ".WenHuo", "readlog.ndjson");
  const before = await readFile(notePath, "utf8");
  const logBefore = await readFile(logPath, "utf8");
  const id = before.match(/wh: "([0-9a-f]{8})"/)?.[1];
  assert.ok(id);
  const { text } = await invoke(
    "extract",
    "sub/某文.md",
    "--dry-run",
    "--json"
  );
  const parsed = JSON.parse(text);
  assert.equal(parsed.parent, id);
  assert.equal(parsed.dryRun, true);
  assert.equal(await readFile(notePath, "utf8"), before);
  assert.equal(await readFile(logPath, "utf8"), logBefore);
});

test("extract --dry-run 没有高亮时也不认领", async () => {
  await invoke("init");
  const notePath = join(root, "sub", "随笔.md");
  const before = await readFile(notePath, "utf8");
  const { code } = await invoke("extract", "sub/随笔.md", "--dry-run");
  assert.equal(code, 1);
  assert.equal(await readFile(notePath, "utf8"), before);
});

test("正文没有高亮时报错", async () => {
  await invoke("init");
  const { code } = await invoke("extract", "sub/随笔.md");
  assert.equal(code, 1);
  // 真写入的命令仍先认领，哪怕随后发现没有高亮。
  const after = await readFile(join(root, "sub", "随笔.md"), "utf8");
  assert.match(after, /wh: "[0-9a-f]{8}"/);
});

test("今天切的切片次日才入队", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  await invoke("extract", "sub/某文.md");
  const today = JSON.parse((await invoke("queue", "--json")).text);
  const paths = today.entries.map((entry: { path: string }) => entry.path);
  assert.equal(
    paths.some((path: string) => path.includes("切片-")),
    false
  );
});

test("extract 拒绝不存在的笔记", async () => {
  await invoke("init");
  const { code } = await invoke("extract", "sub/不存在.md");
  assert.equal(code, 1);
});

test("priority 与 retire 生效", async () => {
  await invoke("init");
  await invoke("priority", "sub/随笔.md", "20");
  await invoke("retire", "sub/随笔.md");
  const { text } = await invoke("queue", "--json");
  const parsed = JSON.parse(text);
  assert.equal(
    parsed.entries.some(
      (entry: { path: string }) => entry.path === "sub/随笔.md"
    ),
    false
  );
});

test("priority 的目录形式默认只报不写", async () => {
  await invoke("init");
  const { code, text } = await invoke("priority", "sub", "30", "--json");
  assert.equal(code, 0);
  const parsed = JSON.parse(text);
  assert.equal(parsed.written, false);
  assert.equal(parsed.notes.length, 2);
  const queue = await invoke("queue", "--json");
  assert.deepEqual(
    JSON.parse(queue.text).entries.map(
      (entry: { priority: number }) => entry.priority
    ),
    [50, 50]
  );
});

test("priority 的目录形式加 --yes 才落盘", async () => {
  await invoke("init");
  const { text } = await invoke("priority", "sub", "30", "--yes", "--json");
  assert.equal(JSON.parse(text).written, true);
  const queue = await invoke("queue", "--json");
  assert.deepEqual(
    JSON.parse(queue.text).entries.map(
      (entry: { priority: number }) => entry.priority
    ),
    [30, 30]
  );
});

test("priority 的目录形式会给整批认领", async () => {
  await invoke("init");
  await invoke("priority", "sub", "30", "--yes");
  const note = await readFile(join(root, "sub", "随笔.md"), "utf8");
  assert.match(note, /^---\nwh: "[0-9a-f]{8}"\nwh-priority: 30\n---\n/);
});

test("priority 拒绝不存在的目录", async () => {
  await invoke("init");
  const { code } = await invoke("priority", "没有这个目录", "30", "--yes");
  assert.equal(code, 1);
});

test("doctor 在干净库上不报问题", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  await invoke("extract", "sub/某文.md");
  const { code, text } = await invoke("doctor", "--json");
  assert.equal(code, 0);
  const parsed = JSON.parse(text);
  assert.deepEqual(parsed.findings, []);
  assert.equal(parsed.notes, 3);
});

test("不认识命令时退出码非零", async () => {
  const { code } = await invoke("不存在的命令");
  assert.equal(code, 1);
});

test("命令名撞上对象原型时仍当不认识", async () => {
  const { code, err } = await invokeCaptured("toString");
  assert.equal(code, 1);
  assert.match(err, /不认识的命令：toString/);
});

test("wh 不带参数就是看队列", async () => {
  await invoke("init");
  const bare = await invoke();
  const named = await invoke("queue");
  assert.equal(bare.code, 0);
  assert.equal(bare.text, named.text);
  assert.match(bare.text, /今日队列/);
});

test("next 读队列第一条，不用打路径", async () => {
  await invoke("init");
  const { code, text } = await invoke("next", "--json");
  assert.equal(code, 0);
  const parsed = JSON.parse(text);
  assert.equal(parsed.path, "sub/某文.md");
  assert.equal(parsed.reps, 1);

  const second = JSON.parse((await invoke("next", "--json")).text);
  assert.equal(second.path, "sub/随笔.md");
});

test("next 的轮次标题走 stdout", async () => {
  await invoke("init");
  const { code, text, err } = await invokeCaptured("next");
  assert.equal(code, 0);
  assert.match(text, /第 1 轮/);
  assert.equal(err.includes("第 1 轮"), false);
});

test("next 在没有可读的时报错", async () => {
  await invoke("init");
  await invoke("next");
  await invoke("next");
  const { code } = await invoke("next");
  assert.equal(code, 1);
});

test("cut 切刚读那篇的高亮", async () => {
  await invoke("init");
  await invoke("next");
  const { code, text } = await invoke("cut", "--json");
  assert.equal(code, 0);
  assert.equal(JSON.parse(text).created.length, 1);
});

test("done 了结刚读那篇", async () => {
  await invoke("init");
  await invoke("next");
  const { code, text } = await invoke("done", "--json");
  assert.equal(code, 0);
  const done = JSON.parse(text);
  assert.equal(done.retired, true);
  assert.equal(done.path, "sub/某文.md");

  const retire = JSON.parse(
    (await invoke("retire", "sub/随笔.md", "--json")).text
  );
  assert.equal(retire.retired, true);
  assert.equal(retire.path, "sub/随笔.md");
});

test("later 默认推一天，也可指定天数", async () => {
  await invoke("init");
  const first = JSON.parse((await invoke("next", "--json")).text);
  const one = JSON.parse((await invoke("later", "--json")).text);
  assert.deepEqual(Object.keys(one).sort(), [...LATER_JSON_FIELDS].sort());
  assert.equal(one.days, 1);
  assert.equal(one.due, shift(first.due, 1));
  assert.equal("dueBefore" in one, false);
  assert.equal("postponedTo" in one, false);

  const three = JSON.parse((await invoke("later", "3", "--json")).text);
  assert.equal(three.days, 3);
  assert.equal(three.due, shift(one.due, 3));
});

test("还没读就 cut 会报错", async () => {
  await invoke("init");
  const { code } = await invoke("cut");
  assert.equal(code, 1);
});

test("末尾半行不丢已有阅读，坏行进 .bad", async () => {
  await invoke("init");
  await writeFile(
    join(root, "sub", "坏.md"),
    '---\nwh: "note0001"\n---\n\n正文\n',
    "utf8"
  );
  const day = dayKey(Date.now());
  const read = JSON.stringify({
    kind: "read",
    at: 3_000,
    id: "note0001",
    day,
    intervalBefore: null,
  });
  await writeFile(
    join(root, ".WenHuo", "readlog.ndjson"),
    `${read}\n{"kind":"read"`,
    "utf8"
  );

  const first = await invokeCaptured("queue", "--json");
  assert.equal(first.code, 0);
  const paths = JSON.parse(first.text).entries.map(
    (entry: { path: string }) => entry.path
  );
  assert.equal(paths.includes("sub/坏.md"), false);
  assert.match(first.err, /readlog\.ndjson:2 最后一行不完整/);
  const bad = await readFile(
    join(root, ".WenHuo", "readlog.ndjson.bad"),
    "utf8"
  );
  assert.match(bad, /\{"kind":"read"/);

  await invokeCaptured("queue", "--json");
  const again = await readFile(
    join(root, ".WenHuo", "readlog.ndjson.bad"),
    "utf8"
  );
  assert.equal(again.split('{"kind":"read"').length, 2);
});

test("中间坏行之后的优先级仍生效", async () => {
  await invoke("init");
  await writeFile(
    join(root, "sub", "坏.md"),
    '---\nwh: "note0001"\n---\n\n正文\n',
    "utf8"
  );
  const lines = [
    JSON.stringify({ kind: "priority", at: 1_000, id: "note0001", value: 10 }),
    "不是 JSON",
    JSON.stringify({ kind: "priority", at: 2_000, id: "note0001", value: 11 }),
    "",
  ].join("\n");
  await writeFile(join(root, ".WenHuo", "readlog.ndjson"), lines, "utf8");

  const { code, text, err } = await invokeCaptured("queue", "--json");
  assert.equal(code, 0);
  const entry = JSON.parse(text).entries.find(
    (item: { path: string }) => item.path === "sub/坏.md"
  );
  assert.equal(entry.priority, 11);
  assert.match(err, /readlog\.ndjson:2 不是合法 JSON，之后的记录仍被读取/);
});

test("事件时间倒退时非零退出，消息带文件名与两个时间", async () => {
  await invoke("init");
  const lines = [
    JSON.stringify({ kind: "retire", at: 2_000, id: "note0001" }),
    JSON.stringify({ kind: "retire", at: 1_000, id: "note0001" }),
    "",
  ].join("\n");
  await writeFile(join(root, ".WenHuo", "readlog.ndjson"), lines, "utf8");

  const { code, err } = await invokeCaptured("queue");
  assert.equal(code, 1);
  assert.match(err, /readlog\.ndjson 事件时间倒退：2000 → 1000/);
});

test("doctor 报出非法日期，queue 不崩", async () => {
  await invoke("init");
  await writeFile(
    join(root, "sub", "坏.md"),
    '---\nwh: "note0001"\n---\n\n正文\n',
    "utf8"
  );
  const line = JSON.stringify({
    kind: "read",
    at: 1_000,
    id: "note0001",
    day: "2026-02-31",
    intervalBefore: null,
  });
  await writeFile(join(root, ".WenHuo", "readlog.ndjson"), `${line}\n`, "utf8");

  const queue = await invokeCaptured("queue", "--json");
  assert.equal(queue.code, 0);

  const doctor = await invokeCaptured("doctor", "--json");
  assert.equal(doctor.code, 1);
  const findings = JSON.parse(doctor.text).findings as Array<{
    kind: string;
    detail: string;
  }>;
  const dated = findings.find((item) => item.kind === "非法日期");
  assert.ok(dated);
  assert.match(dated.detail, /sub\/坏\.md（note0001）/);
  assert.match(dated.detail, /2026-02-31/);
});

test("挖空默认遮住，翻牌才看见，评分改下次出现", async () => {
  await invoke("init");
  const secret1 = "分散学习的答案";
  const secret2 = "测试效应的答案";
  await writeFile(
    join(root, "sub", "挖空.md"),
    `甲是 {{c1::${secret1}}}。乙是 {{c2::${secret2}}}。\n`,
    "utf8"
  );

  const read = await invoke("read", "sub/挖空.md");
  assert.equal(read.code, 0);
  assert.equal(read.text.includes(secret1), false);
  assert.equal(read.text.includes(secret2), false);
  assert.match(read.text, /\[…\]/);
  const disk = await readFile(join(root, "sub", "挖空.md"), "utf8");
  assert.match(disk, new RegExp(secret1));

  const early = await invokeCaptured("review");
  assert.equal(early.code, 1);
  assert.match(early.err, /没有该复习的卡片/);

  const opened = await invoke("flip");
  assert.equal(opened.code, 0);
  assert.match(opened.text, new RegExp(secret1));
  assert.match(opened.text, new RegExp(secret2));

  const made = await invoke("card", "sub/挖空.md", "--json");
  assert.equal(made.code, 0);
  const cut = JSON.parse(made.text) as { created: string[] };
  assert.equal(cut.created.length, 2);

  const queue = await invoke("queue", "--json");
  const entries = JSON.parse(queue.text).entries as Array<{
    path: string;
    category: string;
  }>;
  assert.equal(
    entries.some(
      (entry) => entry.category === "card" && entry.path.includes("卡片-")
    ),
    true
  );

  const tooSoon = await invokeCaptured("grade", "good");
  assert.equal(tooSoon.code, 1);
  assert.match(tooSoon.err, /先运行 wh next 或 wh review/);

  const first = await invoke("review", "--json");
  assert.equal(first.code, 0);
  const face = JSON.parse(first.text) as {
    cloze: string;
    prompt: string;
    revealed: boolean;
  };
  assert.equal(face.revealed, false);
  const hidden = face.cloze === "c1" ? secret1 : secret2;
  const sibling = face.cloze === "c1" ? secret2 : secret1;
  assert.equal(face.prompt.includes(hidden), false);
  assert.equal(face.prompt.includes(sibling), false);

  const unflipped = await invokeCaptured("grade", "again");
  assert.equal(unflipped.code, 1);
  assert.match(unflipped.err, /先 wh flip/);

  const answer = await invoke("flip", "--json");
  assert.equal(answer.code, 0);
  const revealed = JSON.parse(answer.text) as {
    answer: string;
    revealed: boolean;
  };
  assert.equal(revealed.revealed, true);
  assert.equal(revealed.answer.includes(hidden), true);
  assert.equal(revealed.answer.includes(sibling), false);

  const again = await invoke("grade", "again", "--json");
  assert.equal(again.code, 0);
  const againBody = JSON.parse(again.text) as {
    due: string;
    intervalDays: number;
    grade: string;
  };
  assert.equal(againBody.grade, "again");
  assert.ok(againBody.intervalDays >= 1);
  assert.ok(againBody.due > dayKey(Date.now()));

  const second = await invoke("review", "--json");
  assert.equal(second.code, 0);
  const secondFace = JSON.parse(second.text) as {
    cloze: string;
    prompt: string;
  };
  assert.notEqual(secondFace.cloze, face.cloze);
  const otherSecret = secondFace.cloze === "c1" ? secret1 : secret2;
  assert.equal(secondFace.prompt.includes(otherSecret), false);
  await invoke("flip");
  const easy = await invoke("grade", "easy", "--json");
  const easyBody = JSON.parse(easy.text) as {
    intervalDays: number;
    due: string;
  };
  assert.notEqual(easyBody.intervalDays, againBody.intervalDays);
  assert.notEqual(easyBody.due, againBody.due);

  const done = await invokeCaptured("review");
  assert.equal(done.code, 1);
  assert.match(done.err, /没有该复习的卡片/);

  const cardPath = cut.created[0];
  assert.ok(cardPath);
  const refused = await invokeCaptured("read", cardPath);
  assert.equal(refused.code, 1);
  assert.match(refused.err, /这是卡片/);
});

test("围栏里的挖空不会被收成卡片", async () => {
  await invoke("init");
  await writeFile(
    join(root, "sub", "示例.md"),
    "```\n{{c1::不要收}}\n```\n",
    "utf8"
  );
  await invoke("read", "sub/示例.md");
  const made = await invokeCaptured("card");
  assert.equal(made.code, 1);
  assert.match(made.err, /没有挖空/);
});

test("同一编号的两个空收成一张卡", async () => {
  await invoke("init");
  await writeFile(
    join(root, "sub", "多空.md"),
    "{{c1::甲}} 与 {{c1::乙}}\n",
    "utf8"
  );
  await invoke("read", "sub/多空.md");
  const made = await invoke("card", "--json");
  const cut = JSON.parse(made.text) as { created: string[] };
  assert.equal(cut.created.length, 1);
  const review = await invoke("review", "--json");
  const face = JSON.parse(review.text) as { prompt: string };
  assert.equal(face.prompt.includes("甲"), false);
  assert.equal(face.prompt.includes("乙"), false);
  const flip = await invoke("flip", "--json");
  const answer = JSON.parse(flip.text) as { answer: string };
  assert.equal(answer.answer.includes("甲"), true);
  assert.equal(answer.answer.includes("乙"), true);
});

test("写好挖空后 wh next 遮住答案，评分改到期日", async () => {
  await invoke("init");
  const secret = "拉开";
  await writeFile(
    join(root, "sub", "回忆.md"),
    `间隔是 {{c1::${secret}}} 的。\n`,
    "utf8"
  );
  await invoke("read", "sub/回忆.md");
  const made = await invoke("card", "sub/回忆.md");
  assert.match(made.text, /收成 1 张卡片/);
  const shown = await invoke("next");
  assert.equal(shown.code, 0);
  assert.equal(shown.text.includes(secret), false);
  assert.match(shown.text, /\[…\]/);
  const answer = await invoke("flip");
  assert.match(answer.text, new RegExp(secret));
  const graded = JSON.parse((await invoke("grade", "good", "--json")).text) as {
    due: string;
    leech: boolean;
  };
  assert.equal(graded.leech, false);
  assert.ok(graded.due > dayKey(Date.now()));
  const queue = JSON.parse((await invoke("queue", "--json")).text) as {
    entries: Array<{ path: string }>;
  };
  assert.equal(
    queue.entries.some((entry) => entry.path.includes("卡片-")),
    false
  );
});

test("推后时把还没收的挖空收成卡片", async () => {
  await invoke("init");
  await writeFile(join(root, "sub", "推迟.md"), "{{c1::会排上}}。\n", "utf8");
  await invoke("read", "sub/推迟.md");
  const later = await invoke("later");
  assert.equal(later.code, 0);
  assert.match(later.text, /收成 1 张卡片/);
  const queue = JSON.parse((await invoke("queue", "--json")).text) as {
    entries: Array<{ category: string; path: string }>;
  };
  assert.equal(
    queue.entries.some((entry) => entry.category === "card"),
    true
  );
  assert.equal(
    queue.entries.some((entry) => entry.path.includes("会排上")),
    false
  );
});

test("切片里的挖空在同一次切出时收成卡片", async () => {
  await invoke("init");
  await writeFile(
    join(root, "sub", "带空.md"),
    "==甲是 {{c1::藏起来}}。==\n",
    "utf8"
  );
  const cut = JSON.parse(
    (await invoke("extract", "sub/带空.md", "--json")).text
  ) as { created: string[]; cards: string[]; dryRun: boolean };
  assert.equal(cut.created.length, 1);
  assert.equal(cut.cards.length, 1);
  assert.equal(cut.dryRun, false);
  const card = await readFile(join(root, cut.cards[0] as string), "utf8");
  assert.match(card, /藏起来/);
  assert.match(card, /wh-kind: card/);
});

test("阅读流水把这一轮记成 good", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  const log = await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8");
  const events = parseNdjson<Event>(log, "readlog.ndjson");
  const read = events.find((event) => event.kind === "read");
  assert.ok(read && read.kind === "read");
  if (read.kind !== "read") return;
  assert.equal(read.grade, "good");
  assert.equal(read.elapsed, 0);
});

test("手改的到期日会被流水盖回，第二次值没变就不再改文件", async () => {
  await invoke("init");
  await invoke("read", "sub/某文.md");
  const file = join(root, "sub", "某文.md");
  const written = await readFile(file, "utf8");
  const due = written.match(/wh-due: (\d{4}-\d{2}-\d{2})/)?.[1];
  assert.ok(due);
  await writeFile(
    file,
    written.replace(`wh-due: ${due}`, "wh-due: 1999-01-01"),
    "utf8"
  );
  const repaired = await invokeCaptured("queue");
  assert.match(repaired.err, /警告：sub\/某文.md 的 wh-due/);
  const after = await readFile(file, "utf8");
  assert.match(after, new RegExp(`wh-due: ${due}`));
  assert.equal(after.includes("1999-01-01"), false);
  assert.equal(after.includes("stability"), false);
  assert.equal(after.includes("difficulty"), false);
  assert.equal(after.includes("\nreps:"), false);
  await invoke("queue");
  assert.equal(await readFile(file, "utf8"), after);
});

test("投影保留 BOM，正文一个字不动", async () => {
  await invoke("init");
  await writeFile(join(root, "sub", "bom.md"), "\uFEFF正文保持\n", "utf8");
  await invoke("read", "sub/bom.md");
  const text = await readFile(join(root, "sub", "bom.md"), "utf8");
  assert.equal(text.startsWith("\uFEFF"), true);
  assert.match(text, /wh-due: \d{4}-\d{2}-\d{2}/);
  assert.equal(text.endsWith("正文保持\n"), true);
});

test("分诊只改可读性，稍后不排队，丢弃仍留着文件", async () => {
  await invoke("init");
  const original = await readFile(join(root, "sub", "随笔.md"), "utf8");
  const later = JSON.parse(
    (await invoke("triage", "稍后", "sub/随笔.md", "--json")).text
  ) as { held: boolean; from: null };
  assert.equal(later.held, true);
  assert.equal(later.from, null);
  const claimed = await readFile(join(root, "sub", "随笔.md"), "utf8");
  assert.equal(claimed.endsWith(original), true);
  const held = JSON.parse((await invoke("queue", "--json")).text) as {
    entries: Array<{ path: string }>;
  };
  assert.equal(
    held.entries.some((entry) => entry.path === "sub/随笔.md"),
    false
  );

  await invoke("triage", "now", "sub/随笔.md");
  const now = JSON.parse((await invoke("queue", "--json")).text) as {
    entries: Array<{ path: string }>;
  };
  assert.equal(now.entries[0]?.path, "sub/随笔.md");

  const today = dayKey(Date.now());
  const first = JSON.parse(
    (await invoke("triage", "week", "sub/某文.md", "--json")).text
  ) as { from: string };
  const second = JSON.parse(
    (await invoke("triage", "week", "sub/随笔.md", "--json")).text
  ) as { from: string };
  assert.equal(first.from, today);
  assert.equal(second.from, addDays(today, 1));

  await invoke("triage", "drop", "sub/随笔.md");
  const dropped = JSON.parse((await invoke("queue", "--json")).text) as {
    entries: Array<{ path: string }>;
  };
  assert.equal(
    dropped.entries.some((entry) => entry.path === "sub/随笔.md"),
    false
  );
  const kept = await readFile(join(root, "sub", "随笔.md"), "utf8");
  assert.match(kept, /没有 frontmatter/);
});

test("一条线每天只放自己的配额，另一篇仍能进来", async () => {
  await invoke("init");
  await writeFile(join(root, "sub", "甲1.md"), "一\n", "utf8");
  await writeFile(join(root, "sub", "甲2.md"), "二\n", "utf8");
  await writeFile(join(root, "sub", "甲3.md"), "三\n", "utf8");
  await invoke("priority", "sub/甲1.md", "0");
  await invoke("priority", "sub/甲2.md", "1");
  await invoke("priority", "sub/甲3.md", "2");
  await invoke("strand", "长文", "--quota", "1");
  await invoke("strand", "长文", "sub/甲1.md");
  await invoke("strand", "长文", "sub/甲2.md");
  await invoke("strand", "长文", "sub/甲3.md");
  const queue = JSON.parse((await invoke("queue", "--json")).text) as {
    entries: Array<{ path: string }>;
  };
  const mine = queue.entries.filter((entry) => entry.path.startsWith("sub/甲"));
  assert.equal(mine.length, 1);
  assert.equal(mine[0]?.path, "sub/甲1.md");
  assert.equal(
    queue.entries.some((entry) => entry.path === "sub/随笔.md"),
    true
  );
});

test("遮挡能框住、翻开、评分，并且和挖空用同一档间隔", async () => {
  await invoke("init");
  await writeFile(
    join(root, "sub", "空.md"),
    "间隔效应是 {{c1::分散}}。\n",
    "utf8"
  );
  await invoke("card", "sub/空.md");
  await invoke("review");
  await invoke("flip");
  const cloze = JSON.parse((await invoke("grade", "good", "--json")).text) as {
    intervalDays: number;
  };

  await writeFile(join(root, "sub", "图.png"), "png", "utf8");
  const boxed = await invoke(
    "box",
    "sub/图.png",
    "c1",
    "10",
    "20",
    "30",
    "15",
    "--json"
  );
  assert.equal(boxed.code, 0);
  const made = JSON.parse(
    (await invoke("occlude", "sub/图.png", "--json")).text
  ) as {
    created: string[];
    preview: string;
  };
  assert.equal(made.created.length, 1);
  const cardPath = made.created[0] as string;
  const card = await readFile(join(root, cardPath), "utf8");
  assert.equal(card.includes("10%"), false);
  assert.match(card, /遮挡 c1/);
  const preview = await readFile(join(root, made.preview), "utf8");
  assert.equal(preview.includes("http"), false);

  const queue = JSON.parse((await invoke("queue", "--json")).text) as {
    entries: Array<{ path: string; category: string }>;
  };
  assert.equal(queue.entries[0]?.category, "card");
  assert.equal(queue.entries[0]?.path, cardPath);

  const review = JSON.parse((await invoke("review", "--json")).text) as {
    prompt: string;
    revealed: boolean;
  };
  assert.equal(review.revealed, false);
  assert.equal(review.prompt.includes("10%"), false);
  const flip = JSON.parse((await invoke("flip", "--json")).text) as {
    answer: string;
  };
  assert.match(flip.answer, /左 10%/);
  const graded = JSON.parse((await invoke("grade", "good", "--json")).text) as {
    intervalDays: number;
    due: string;
  };
  assert.equal(graded.intervalDays, cloze.intervalDays);
  const projected = await readFile(join(root, cardPath), "utf8");
  assert.match(projected, new RegExp(`wh-due: ${graded.due}`));
  assert.equal(projected.includes("stability"), false);
  assert.equal(projected.includes("10%"), false);
});

function shift(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
