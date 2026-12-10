/**
 * 契约表与实现必须一致。
 * 手删 COMMANDS 里任一命令名，或手删 JSON_FIELDS 里任一键，这里就红。
 */

import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  COMMANDS,
  DEFERRED_FIELDS,
  JSON_FIELDS,
  QUOTA_FIELDS,
  QUEUE_ENTRY_FIELDS,
} from "./contract.ts";
import { setSink } from "./render.ts";
import { DISPATCH, run } from "./run.ts";

const sink = (text: string) => process.stdout.write(text);

function keysOf(value: unknown): string[] {
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value)
  );
  return Object.keys(value).sort();
}

function expectKeys(value: unknown, expected: readonly string[]): void {
  assert.deepEqual(keysOf(value), [...expected].sort());
}

async function json(
  dir: string,
  argv: readonly string[]
): Promise<{ code: number; body: Record<string, unknown> }> {
  const chunks: string[] = [];
  setSink((text) => chunks.push(text));
  const code = await run([...argv, "--json", "--root", dir]);
  const text = chunks.join("");
  assert.equal(text.length > 0, true, `${argv.join(" ")} 没有 --json 输出`);
  return { code, body: JSON.parse(text) as Record<string, unknown> };
}

test("分发的命令名与契约表一致，少一个多一个都红", () => {
  assert.deepEqual(Object.keys(DISPATCH).sort(), [...COMMANDS].sort());
});

test("每条命令的 --json 键与契约表一致，少一个多一个都红", async () => {
  for (const name of COMMANDS) {
    assert.ok(name in JSON_FIELDS, `契约表缺命令：${name}`);
  }

  const dir = await mkdtemp(join(tmpdir(), "wh-contract-"));
  const bad = await mkdtemp(join(tmpdir(), "wh-contract-bad-"));
  try {
    await mkdir(join(dir, "sub"));
    await writeFile(join(dir, "某文.md"), "# 某文\n\n==要切。==\n", "utf8");
    await writeFile(join(dir, "sub", "随笔.md"), "没有高亮。\n", "utf8");

    const init = await json(dir, ["init"]);
    assert.equal(init.code, 0);
    expectKeys(init.body, JSON_FIELDS.init);

    const queue = await json(dir, ["queue"]);
    assert.equal(queue.code, 0);
    expectKeys(queue.body, JSON_FIELDS.queue);
    const entries = queue.body.entries as unknown[];
    assert.ok(entries.length > 0);
    expectKeys(entries[0], QUEUE_ENTRY_FIELDS);
    expectKeys(queue.body.quota, QUOTA_FIELDS);
    expectKeys(queue.body.deferred, DEFERRED_FIELDS);

    const doctor = await json(dir, ["doctor"]);
    assert.equal(doctor.code, 0);
    expectKeys(doctor.body, JSON_FIELDS.doctor);

    const read = await json(dir, ["read", "某文.md"]);
    assert.equal(read.code, 0);
    expectKeys(read.body, JSON_FIELDS.read);

    const cut = await json(dir, ["cut"]);
    assert.equal(cut.code, 0);
    expectKeys(cut.body, JSON_FIELDS.cut);

    const extract = await json(dir, ["extract", "某文.md"]);
    assert.equal(extract.code, 0);
    expectKeys(extract.body, JSON_FIELDS.extract);

    const point = await json(dir, ["point", "某文.md"]);
    assert.equal(point.code, 0);
    expectKeys(point.body, JSON_FIELDS.point);

    const priority = await json(dir, ["priority", "某文.md", "20"]);
    assert.equal(priority.code, 0);
    expectKeys(priority.body, JSON_FIELDS.priority);

    const directory = await json(dir, ["priority", "sub", "30"]);
    assert.equal(directory.code, 0);
    expectKeys(directory.body, JSON_FIELDS.priorityDirectory);

    const later = await json(dir, ["later"]);
    assert.equal(later.code, 0);
    expectKeys(later.body, JSON_FIELDS.later);
    const laterBatch = await json(dir, ["later", "--path", "没有这个前缀"]);
    assert.equal(laterBatch.code, 0);
    expectKeys(laterBatch.body, JSON_FIELDS.laterBatch);
    assert.equal(laterBatch.body.written, false);
    assert.equal(laterBatch.body.dryRun, true);

    const next = await json(dir, ["next"]);
    assert.equal(next.code, 0);
    expectKeys(next.body, JSON_FIELDS.next);

    const done = await json(dir, ["done"]);
    assert.equal(done.code, 0);
    expectKeys(done.body, JSON_FIELDS.done);

    const retire = await json(dir, ["retire", "某文.md"]);
    assert.equal(retire.code, 0);
    expectKeys(retire.body, JSON_FIELDS.retire);

    await writeFile(
      join(dir, "挖空.md"),
      "间隔效应是 {{c1::分散}} 比集中更好。\n",
      "utf8"
    );
    const card = await json(dir, ["card", "挖空.md"]);
    assert.equal(card.code, 0);
    expectKeys(card.body, JSON_FIELDS.card);
    const review = await json(dir, ["review"]);
    assert.equal(review.code, 0);
    expectKeys(review.body, JSON_FIELDS.review);
    assert.equal(String(review.body.prompt).includes("分散"), false);
    const flip = await json(dir, ["flip"]);
    assert.equal(flip.code, 0);
    expectKeys(flip.body, JSON_FIELDS.flip);
    assert.equal(String(flip.body.answer).includes("分散"), true);
    const grade = await json(dir, ["grade", "good"]);
    assert.equal(grade.code, 0);
    expectKeys(grade.body, JSON_FIELDS.grade);

    await writeFile(join(dir, "图.png"), "png", "utf8");
    const box = await json(dir, [
      "box",
      "图.png",
      "c1",
      "10",
      "20",
      "30",
      "15",
    ]);
    assert.equal(box.code, 0);
    expectKeys(box.body, JSON_FIELDS.box);
    const occlude = await json(dir, ["occlude", "图.png"]);
    assert.equal(occlude.code, 0);
    expectKeys(occlude.body, JSON_FIELDS.occlude);
    const scan = await json(dir, ["scan"]);
    assert.equal(scan.code, 0);
    expectKeys(scan.body, JSON_FIELDS.scan);
    const strand = await json(dir, ["strand", "甲", "某文.md", "--quota", "1"]);
    assert.equal(strand.code, 0);
    expectKeys(strand.body, JSON_FIELDS.strand);
    await writeFile(join(dir, "分诊.md"), "新来的。\n", "utf8");
    const triage = await json(dir, ["triage", "today", "分诊.md"]);
    assert.equal(triage.code, 0);
    expectKeys(triage.body, JSON_FIELDS.triage);

    const auto = await json(dir, ["auto-postpone", "--dry-run"]);
    assert.equal(auto.code, 0);
    expectKeys(auto.body, JSON_FIELDS["auto-postpone"]);
    const mercy = await json(dir, ["mercy", "--days", "2", "--dry-run"]);
    assert.equal(mercy.code, 0);
    expectKeys(mercy.body, JSON_FIELDS.mercy);
    const subset = await json(dir, ["subset", "--path", "sub", "--mode", "all"]);
    assert.equal(subset.code, 0);
    expectKeys(subset.body, JSON_FIELDS.subset);
    const browse = await json(dir, ["browse"]);
    assert.equal(browse.code, 0);
    expectKeys(browse.body, JSON_FIELDS.browse);
    const tree = await json(dir, ["tree"]);
    assert.equal(tree.code, 0);
    expectKeys(tree.body, JSON_FIELDS.tree);
    const stats = await json(dir, ["stats"]);
    assert.equal(stats.code, 0);
    expectKeys(stats.body, JSON_FIELDS.stats);
    const cleared = await json(dir, ["subset", "--clear"]);
    assert.equal(cleared.code, 0);
    expectKeys(cleared.body, JSON_FIELDS.subset);
    const forgotten = await json(dir, ["forget", "分诊.md"]);
    assert.equal(forgotten.code, 0);
    expectKeys(forgotten.body, JSON_FIELDS.forget);
    const remembered = await json(dir, ["remember", "分诊.md"]);
    assert.equal(remembered.code, 0);
    expectKeys(remembered.body, JSON_FIELDS.remember);
    await writeFile(join(dir, "选区.md"), "甲句要留下。后面还有。\n", "utf8");
    const mark = await json(dir, ["mark", "选区.md", "--text", "甲句要留下。"]);
    assert.equal(mark.code, 0);
    expectKeys(mark.body, JSON_FIELDS.mark);
    const created = mark.body.created as string[];
    assert.ok(created.length > 0);
    const origin = await json(dir, ["origin", created[0] as string]);
    assert.equal(origin.code, 0);
    expectKeys(origin.body, JSON_FIELDS.origin);
    const draw = await json(dir, ["draw", "图.png", "--html-only"]);
    assert.equal(draw.code, 0);
    expectKeys(draw.body, JSON_FIELDS.draw);

    await json(bad, ["init"]);
    await writeFile(join(bad, ".WenHuo", "readlog.ndjson"), "坏\n", "utf8");
    const ill = await json(bad, ["doctor"]);
    assert.equal(ill.code, 1);
    expectKeys(ill.body, JSON_FIELDS.doctor);
    const findings = ill.body.findings as unknown[];
    assert.ok(findings.length > 0);
    expectKeys(findings[0], JSON_FIELDS.finding);
  } finally {
    setSink(sink);
    await rm(dir, { recursive: true, force: true });
    await rm(bad, { recursive: true, force: true });
  }
});
