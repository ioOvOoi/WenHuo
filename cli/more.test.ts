/**
 * 过载、子集、来源、画框、忘记与召回。临时库，跑完删掉。
 */

import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openDrawServer } from "./draw-server.ts";
import { run } from "./run.ts";
import { setSink } from "./render.ts";

const sink = (text: string) => process.stdout.write(text);

async function json(
  root: string,
  argv: readonly string[]
): Promise<{ code: number; body: Record<string, unknown>; err: string }> {
  const chunks: string[] = [];
  const errs: string[] = [];
  const write = process.stderr.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    errs.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
    return true;
  }) as typeof process.stderr.write;
  setSink((text) => chunks.push(text));
  try {
    const code = await run([...argv, "--json", "--root", root]);
    const text = chunks.join("");
    return {
      code,
      body: text.trim() === "" ? {} : (JSON.parse(text) as Record<string, unknown>),
      err: errs.join(""),
    };
  } finally {
    process.stderr.write = write;
    setSink(sink);
  }
}

async function text(
  root: string,
  argv: readonly string[]
): Promise<{ code: number; out: string }> {
  const chunks: string[] = [];
  setSink((chunk) => chunks.push(chunk));
  try {
    const code = await run([...argv, "--root", root]);
    return { code, out: chunks.join("") };
  } finally {
    setSink(sink);
  }
}

function note(id: string, body: string): string {
  return `---\nwh: "${id}"\n---\n\n${body}\n`;
}

test("过载推迟放过今天的队列和高优先，铺开不重复写", async () => {
  const root = await mkdtemp(join(tmpdir(), "wh-load-"));
  try {
    assert.equal((await json(root, ["init"])).code, 0);
    const lines: string[] = [];
    let at = 1_700_000_000_000;
    const writeNote = async (name: string, id: string, priority: number) => {
      await writeFile(join(root, name), note(id, name), "utf8");
      lines.push(
        JSON.stringify({
          kind: "read",
          at,
          id,
          day: "2020-01-01",
          intervalBefore: null,
          elapsed: 0,
          grade: "good",
        })
      );
      at += 1;
      lines.push(JSON.stringify({ kind: "priority", at, id, value: priority }));
      at += 1;
    };
    for (let i = 0; i < 10; i++) await writeNote(`急${i}.md`, `a${i}000001`, 0);
    await writeNote("留着.md", "b0000001", 10);
    await writeNote("推走.md", "c0000001", 80);
    await writeFile(join(root, ".WenHuo", "readlog.ndjson"), `${lines.join("\n")}\n`, "utf8");

    const before = await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8");
    const noteBefore = await readFile(join(root, "推走.md"), "utf8");
    const stay = await readFile(join(root, "留着.md"), "utf8");
    const listed = await json(root, ["auto-postpone"]);
    assert.equal(listed.code, 0);
    assert.equal(listed.body.written, false);
    assert.equal(listed.body.dryRun, true);
    assert.deepEqual(
      (listed.body.postponed as { path: string }[]).map((item) => item.path),
      ["推走.md"]
    );
    assert.equal(await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8"), before);
    assert.equal(await readFile(join(root, "推走.md"), "utf8"), noteBefore);

    const dry = await json(root, ["auto-postpone", "--dry-run"]);
    assert.equal(dry.body.written, false);
    assert.deepEqual(
      (dry.body.postponed as { path: string }[]).map((item) => item.path),
      ["推走.md"]
    );
    const clash = await json(root, ["auto-postpone", "--yes", "--dry-run"]);
    assert.equal(clash.code, 1);
    assert.match(clash.err, /不能同时加 --yes 和 --dry-run/);
    assert.equal(await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8"), before);

    const said = await text(root, ["auto-postpone"]);
    assert.equal(said.code, 0);
    assert.match(said.out, /将推迟 1 条/);
    assert.match(said.out, /推走\.md/);
    assert.match(said.out, /加 --yes 才写入/);

    const applied = await json(root, ["auto-postpone", "--days", "1", "--yes"]);
    assert.equal(applied.code, 0);
    assert.equal(applied.body.written, true);
    assert.equal(applied.body.dryRun, false);
    assert.equal((applied.body.postponed as unknown[]).length, 1);
    const again = await json(root, ["auto-postpone", "--yes"]);
    assert.equal(again.body.written, true);
    assert.deepEqual(again.body.postponed, []);

    const mercy = await json(root, ["mercy", "--days", "3"]);
    assert.equal(mercy.code, 0);
    assert.equal(mercy.body.written, false);
    const mercyPaths = (mercy.body.postponed as { path: string }[]).map((item) => item.path);
    assert.equal(mercyPaths.includes("推走.md"), false);
    assert.equal(mercyPaths.includes("留着.md"), true);
    const mercyDry = await json(root, ["mercy", "--days", "3", "--dry-run"]);
    assert.equal(mercyDry.body.written, false);
    assert.deepEqual(
      (mercyDry.body.postponed as { path: string }[]).map((item) => item.path),
      mercyPaths
    );

    const batch = await json(root, ["later", "--path", "留着.md", "--days", "2"]);
    assert.equal(batch.code, 0);
    assert.equal(batch.body.written, false);
    assert.equal((batch.body.postponed as { path: string }[])[0]?.path, "留着.md");
    const byBelow = await json(root, ["later", "--below", "80"]);
    assert.equal(byBelow.body.written, false);
    assert.ok(
      (byBelow.body.postponed as { path: string }[]).some((item) => item.path === "推走.md")
    );
    const byDue = await json(root, ["later", "--due"]);
    assert.equal(byDue.body.written, false);
    const byLeech = await json(root, ["later", "--leech"]);
    assert.equal(byLeech.body.written, false);
    const byStrand = await json(root, ["later", "--strand", "没有这条线"]);
    assert.equal(byStrand.body.written, false);
    assert.deepEqual(byStrand.body.postponed, []);
    const byTier = await json(root, ["later", "--tier", "today"]);
    assert.equal(byTier.body.written, false);

    const still = await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8");
    assert.equal(still.split("\n").filter((line) => line.includes('"postpone"')).length, 1);
    assert.equal(await readFile(join(root, "留着.md"), "utf8"), stay);
    const batchSaid = await text(root, ["later", "--path", "留着.md", "--days", "2"]);
    assert.match(batchSaid.out, /留着\.md/);
    assert.match(batchSaid.out, /加 --yes 才写入/);
    const mercySaid = await text(root, ["mercy", "--days", "3"]);
    assert.match(mercySaid.out, /留着\.md/);
    assert.match(mercySaid.out, /加 --yes 才写入/);

    const batchYes = await json(root, ["later", "--path", "留着.md", "--days", "2", "--yes"]);
    assert.equal(batchYes.body.written, true);
    const mercyYes = await json(root, ["mercy", "--days", "3", "--yes"]);
    assert.equal(mercyYes.body.written, true);
    assert.equal(
      (mercyYes.body.postponed as { path: string }[]).some((item) => item.path === "留着.md"),
      false
    );
    const log = await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8");
    const postpones = log.split("\n").filter((line) => line.includes('"postpone"'));
    assert.equal(postpones.length, 2);
    assert.notEqual(await readFile(join(root, "留着.md"), "utf8"), stay);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("单篇 wh later 不加 --yes 也写入", async () => {
  const root = await mkdtemp(join(tmpdir(), "wh-later-"));
  try {
    assert.equal((await json(root, ["init"])).code, 0);
    await writeFile(join(root, "一篇.md"), "今天读这篇。\n", "utf8");
    assert.equal((await json(root, ["read", "一篇.md"])).code, 0);
    const before = await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8");
    const moved = await json(root, ["later", "2"]);
    assert.equal(moved.code, 0);
    assert.equal(moved.body.path, "一篇.md");
    assert.equal(moved.body.days, 2);
    assert.equal("written" in moved.body, false);
    const after = await readFile(join(root, ".WenHuo", "readlog.ndjson"), "utf8");
    assert.notEqual(after, before);
    assert.equal(after.split("\n").filter((line) => line.includes('"postpone"')).length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("子集、来源、分诊继承、回源、忘记与召回", async () => {
  const root = await mkdtemp(join(tmpdir(), "wh-sub-"));
  try {
    assert.equal((await json(root, ["init"])).code, 0);
    await mkdir(join(root, "只"), { recursive: true });
    await writeFile(join(root, "只", "甲.md"), "# 甲文\n\n来源：某书\n\n==要切的一句。==\n", "utf8");
    await writeFile(join(root, "乙.md"), "另一篇，搜不到甲。\n", "utf8");
    const later = await json(root, ["triage", "later", "只/甲.md"]);
    assert.equal(later.code, 0);
    const cut = await json(root, ["extract", "只/甲.md"]);
    assert.equal(cut.code, 0);
    const slice = (cut.body.created as string[])[0] as string;
    const sliceText = await readFile(join(root, slice), "utf8");
    assert.match(sliceText, /标题：甲文/);
    assert.match(sliceText, /出处：某书/);
    assert.match(sliceText, /来源：\[\[甲\]\]/);
    const held = await json(root, ["browse", "--tier", "later"]);
    const heldPaths = (held.body.notes as { path: string }[]).map((item) => item.path);
    assert.equal(heldPaths.includes("只/甲.md"), true);
    assert.equal(heldPaths.includes(slice), true);

    const subset = await json(root, ["subset", "--path", "只/", "--mode", "all"]);
    assert.equal(subset.code, 0);
    const paths = subset.body.paths as string[];
    assert.equal(paths.includes("乙.md"), false);
    assert.equal(paths.includes("只/甲.md"), true);
    const searched = await json(root, ["subset", "--search", "搜不到甲", "--mode", "all"]);
    assert.deepEqual(searched.body.paths, ["乙.md"]);
    const parent = await json(root, ["subset", "--parent", "只/甲.md", "--mode", "outstanding"]);
    const parentPaths = parent.body.paths as string[];
    assert.equal(parentPaths.includes(slice), true);
    await json(root, ["subset", "--clear"]);

    const origin = await json(root, ["origin", slice]);
    assert.equal(origin.code, 0);
    assert.equal(origin.body.parentPath, "只/甲.md");
    assert.equal(origin.body.title, "甲文");
    assert.equal(origin.body.source, "某书");
    assert.ok((origin.body.line as number) > 1);

    const dropped = await json(root, ["triage", "drop", "乙.md"]);
    assert.equal(dropped.body.retired, true);
    const stuck = await json(root, ["triage", "today", "乙.md"]);
    assert.equal(stuck.code, 1);
    assert.match(stuck.err, /不会把它重新排队/);
    const back = await json(root, ["remember", "乙.md"]);
    assert.equal(back.code, 0);
    assert.equal(back.body.retired, false);
    const forgotten = await json(root, ["forget", "乙.md"]);
    assert.equal(forgotten.body.tail, true);
    assert.equal(forgotten.body.due, null);
    const remembered = await json(root, ["queue"]);
    const queued = (remembered.body.entries as { path: string }[]).map((item) => item.path);
    assert.equal(queued.includes("乙.md"), true);

    await writeFile(join(root, "选.md"), "前半要留下。后半不动。\n", "utf8");
    const mark = await json(root, ["mark", "选.md", "--text", "前半要留下。"]);
    assert.equal(mark.code, 0);
    assert.equal(mark.body.marked, true);
    const marked = await readFile(join(root, "选.md"), "utf8");
    assert.match(marked, /==前半要留下。==/);

    const stats = await json(root, ["stats"]);
    assert.equal(typeof stats.body.today, "string");
    assert.equal(typeof stats.body.due, "number");
    assert.equal(typeof stats.body.queued, "number");
    assert.equal(typeof stats.body.done, "number");
    assert.equal(typeof stats.body.leeches, "number");
    assert.ok(Array.isArray(stats.body.strands));
    const tree = await json(root, ["tree"]);
    assert.ok(Array.isArray(tree.body.roots));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("画框页写回同名 json，手填 wh box 仍在", async () => {
  const root = await mkdtemp(join(tmpdir(), "wh-draw-"));
  try {
    assert.equal((await json(root, ["init"])).code, 0);
    await writeFile(join(root, "图.png"), "png", "utf8");
    await writeFile(join(root, "宿主.md"), "# 细胞\n\n来源：图谱\n\n![[图.png]]\n", "utf8");
    const drawn = await json(root, ["draw", "图.png", "--html-only"]);
    assert.equal(drawn.code, 0);
    const html = await readFile(join(root, drawn.body.html as string), "utf8");
    assert.equal(html.includes("http"), false);
    const manual = await json(root, ["box", "图.png", "c1", "10", "20", "30", "15"]);
    assert.equal(manual.code, 0);
    const occlude = await json(root, ["occlude", "图.png"]);
    assert.equal(occlude.code, 0);
    const card = (occlude.body.created as string[])[0] as string;
    const cardText = await readFile(join(root, card), "utf8");
    assert.match(cardText, /标题：细胞/);
    assert.match(cardText, /出处：图谱/);
    assert.equal(cardText.includes("左 10"), false);

    let saved = "";
    const server = await openDrawServer({
      html: "<p>画框</p>",
      onSave: async (boxes) => {
        saved = JSON.stringify(boxes);
      },
    });
    const response = await fetch(`${server.url}save`, {
      method: "POST",
      body: JSON.stringify({ boxes: [{ cloze: "c2", x: 1, y: 2, w: 3, h: 4 }] }),
    });
    assert.equal(response.status, 200);
    await server.closed;
    assert.match(saved, /c2/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
