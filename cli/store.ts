/**
 * 库与流水的读写。CLI 只通过这里碰磁盘。
 */

import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseNdjson, stringifyEntry } from "../core/log.ts";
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

/** 读两个流水，按时间合并。坏行记进 problems，不中断。 */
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
    try {
      events.push(...parseNdjson<Event>(text, file));
    } catch (error) {
      problems.push((error as Error).message);
    }
  }
  events.sort((a, b) => a.at - b.at);
  return { events, problems };
}

export async function appendEvent(root: string, event: Event): Promise<void> {
  const path = journalPath(root, fileFor(event));
  // stringifyEntry 自身以换行结尾，这里不要再补。
  await appendFile(path, stringifyEntry(event), "utf8");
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
