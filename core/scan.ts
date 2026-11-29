/**
 * 扫库。库就是文件夹，里面每一篇 Markdown 笔记都是条目。
 * 没有缓存，每次现扫。
 */

import { access, readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseId, splitNote } from "./frontmatter.ts";
import type { Note } from "./types.ts";

export const LIBRARY_DIR = ".WenHuo";

const SKIP_DIRS = new Set(["node_modules", LIBRARY_DIR]);

export interface ScanProblem {
  readonly path: string;
  readonly message: string;
}

export interface ScanResult {
  readonly notes: Note[];
  readonly problems: ScanProblem[];
}

/** 从 start 向上找 .WenHuo。找不到返回 null。 */
export async function findLibraryRoot(start: string): Promise<string | null> {
  let dir = resolve(start);
  for (;;) {
    try {
      await access(join(dir, LIBRARY_DIR));
      return dir;
    } catch {
      const parent = dirname(dir);
      if (parent === dir) return null;
      dir = parent;
    }
  }
}

export function toRelative(root: string, path: string): string {
  return relative(root, path).split(sep).join("/");
}

/** 从全文解析一篇笔记。只认一行 id，其余不动。 */
export function parseNote(path: string, text: string): Note {
  const { body } = splitNote(text);
  return { path, id: parseId(text), body };
}

export async function scanLibrary(root: string): Promise<ScanResult> {
  const notes: Note[] = [];
  const problems: ScanProblem[] = [];

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
        await walk(full);
        continue;
      }
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".md")) continue;
      const path = toRelative(root, full);
      try {
        const text = await readFile(full, "utf8");
        notes.push(parseNote(path, text));
      } catch (error) {
        problems.push({ path, message: (error as Error).message });
      }
    }
  }

  await walk(root);
  return { notes, problems };
}
