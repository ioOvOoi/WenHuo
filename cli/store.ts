/**
 * 库与流水的读写。CLI 只通过这里碰磁盘。
 */

import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDay } from "../core/day.ts";
import {
  parseNdjson,
  parseNdjsonLenient,
  stringifyEntry,
  type BadNdjsonLine,
} from "../core/log.ts";
import { fileFor, READLOG, REVLOG, type Event } from "../core/journal.ts";
import { projectTopics, type Projection } from "../core/project.ts";
import { findLibraryRoot, LIBRARY_DIR, scanLibrary } from "../core/scan.ts";
import type { Note } from "../core/types.ts";

/** 面向用户的错误：打印消息即可，不带堆栈。 */
export class CliError extends Error {
  override readonly name = "CliError";
}

export async function requireRoot(cwd: string): Promise<string> {
  const root = await findLibraryRoot(cwd);
  if (root === null) {
    throw new CliError("这里没有文火库。先运行 wh init。");
  }
  return root;
}

export function libraryDir(root: string): string {
  return join(root, LIBRARY_DIR);
}

export function journalPath(root: string, file: string): string {
  return join(libraryDir(root), file);
}

/** 建 .WenHuo 与两个空流水。已存在时不动。 */
export async function initLibrary(
  root: string
): Promise<{ created: string[] }> {
  const created: string[] = [];
  await mkdir(libraryDir(root), { recursive: true });
  for (const file of [READLOG, REVLOG]) {
    const path = journalPath(root, file);
    try {
      const existing = await readFile(path, "utf8");
      if (existing !== "") continue;
      created.push(file);
    } catch {
      await writeFile(path, "", "utf8");
      created.push(file);
    }
  }
  return { created };
}

export interface LoadedJournal {
  readonly events: Event[];
  readonly problems: string[];
}

function warn(message: string): void {
  process.stderr.write(`警告：${message}\n`);
}

function badLineMessage(file: string, bad: BadNdjsonLine): string {
  const where = `${file}:${bad.line}`;
  if (bad.trailing) return `${where} 最后一行不完整，已截断到上一个完整记录`;
  if (bad.followed) return `${where} 不是合法 JSON，之后的记录仍被读取`;
  return `${where} 不是合法 JSON`;
}

/** 坏行原文追加进 `<文件>.bad`。同一行已经在里面就不再追加，避免每次读都复制一遍。 */
async function quarantine(
  root: string,
  file: string,
  bad: readonly BadNdjsonLine[]
): Promise<void> {
  const path = `${journalPath(root, file)}.bad`;
  let existing = "";
  try {
    existing = await readFile(path, "utf8");
  } catch {
    existing = "";
  }
  const known = new Set(existing.split(/\r?\n/));
  const fresh = bad.filter((item) => !known.has(item.text));
  if (fresh.length === 0) return;
  const stamped = fresh
    .map(
      (item) =>
        `# ${new Date().toISOString()} ${file}:${item.line}\n${item.text}\n`
    )
    .join("");
  await appendFile(path, stamped, "utf8");
}

/**
 * 单个流水文件内时间必须递增。相等允许（同一毫秒）。
 * 不排序：排序会把倒退盖掉。
 */
function assertFileOrdered(file: string, events: readonly Event[]): void {
  let previousAt: number | null = null;
  for (const event of events) {
    if (event === null || typeof event !== "object") {
      throw new CliError(`${file} 有一条记录不是事件`);
    }
    const at = (event as { at?: unknown }).at;
    if (typeof at !== "number" || !Number.isFinite(at)) {
      const kind = (event as { kind?: unknown }).kind;
      throw new CliError(`${file} 事件缺少时间：${String(kind)}`);
    }
    if (previousAt !== null && at < previousAt) {
      throw new CliError(`${file} 事件时间倒退：${previousAt} → ${at}`);
    }
    previousAt = at;
  }
}

function illegalDay(event: Event): string | null {
  if (event.kind !== "read" && event.kind !== "show" && event.kind !== "flip") {
    return null;
  }
  if (typeof event.day === "string" && isDay(event.day)) return null;
  return typeof event.day === "string" ? event.day : String(event.day);
}

function illegalGrade(event: Event): string | null {
  if (event.kind !== "grade") return null;
  // 流水是外部数据，评分可能不是四档之一。先当成 unknown，再判定。
  const grade = (event as { grade?: unknown }).grade;
  if (
    grade === "again" ||
    grade === "hard" ||
    grade === "good" ||
    grade === "easy"
  ) {
    return null;
  }
  return typeof grade === "string" ? grade : String(grade);
}

/**
 * 读两个流水。坏行进 `.bad` 并警告，不丢已有记录。
 * 时间倒退抛 CliError。合并两个已经递增的文件时才按时间排序。
 */
export async function loadJournal(root: string): Promise<LoadedJournal> {
  const events: Event[] = [];
  const problems: string[] = [];
  for (const file of [READLOG, REVLOG]) {
    let text: string;
    try {
      text = await readFile(journalPath(root, file), "utf8");
    } catch {
      continue;
    }
    if (text.trim() === "") continue;
    const parsed = parseNdjsonLenient<Event>(text);
    if (parsed.bad.length > 0) {
      await quarantine(root, file, parsed.bad);
      for (const bad of parsed.bad) {
        const message = badLineMessage(file, bad);
        problems.push(message);
        warn(message);
      }
    }
    assertFileOrdered(file, parsed.records);
    for (const event of parsed.records) {
      const day = illegalDay(event);
      if (
        day !== null &&
        (event.kind === "read" ||
          event.kind === "show" ||
          event.kind === "flip")
      ) {
        const message = `${file} 非法日期：笔记 ${event.id} 的 day 是 ${JSON.stringify(day)}`;
        problems.push(message);
        warn(message);
        continue;
      }
      const grade = illegalGrade(event);
      if (grade !== null && event.kind === "grade") {
        const message = `${file} 非法评分：笔记 ${event.id} 的 grade 是 ${JSON.stringify(grade)}`;
        problems.push(message);
        warn(message);
        continue;
      }
      events.push(event);
    }
  }
  events.sort((a, b) => a.at - b.at);
  return { events, problems };
}

export async function appendEvent(root: string, event: Event): Promise<void> {
  const file = fileFor(event);
  const line = stringifyEntry(event);
  // 写出去的一行必须能被严格解析读回。宽松解析只用于读已有流水。
  parseNdjson<Event>(line, file);
  await appendFile(journalPath(root, file), line, "utf8");
}

export interface LoadedLibrary {
  readonly root: string;
  readonly notes: readonly Note[];
  readonly problems: readonly string[];
  readonly projection: Projection;
  /** 流水里的事件，按时间升序。 */
  readonly events: readonly Event[];
}

export async function loadLibrary(root: string): Promise<LoadedLibrary> {
  const [{ notes, problems: scanProblems }, journal] = await Promise.all([
    scanLibrary(root),
    loadJournal(root),
  ]);
  return {
    root,
    notes,
    problems: [
      ...scanProblems.map((p) => `${p.path}: ${p.message}`),
      ...journal.problems,
    ],
    projection: projectTopics(journal.events),
    events: journal.events,
  };
}
