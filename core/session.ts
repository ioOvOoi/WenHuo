/**
 * 子集是这一次学习的选择，不是记忆状态。
 * 写在 `.WenHuo/` 里，不进流水，也不进 frontmatter。
 */

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface SubsetSpec {
  readonly mode: "outstanding" | "all";
  readonly prefixes: readonly string[];
  readonly ids: readonly string[];
  readonly query: string | null;
}

const SUBSET = "subset.json";

async function readJson(root: string, name: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(join(root, ".WenHuo", name), "utf8")) as unknown;
  } catch {
    return null;
  }
}

export async function readSubset(root: string): Promise<SubsetSpec | null> {
  const parsed = await readJson(root, SUBSET);
  if (parsed === null || typeof parsed !== "object") return null;
  const raw = parsed as Partial<SubsetSpec>;
  const mode = raw.mode === "all" ? "all" : "outstanding";
  return {
    mode,
    prefixes: Array.isArray(raw.prefixes) ? raw.prefixes.map(String) : [],
    ids: Array.isArray(raw.ids) ? raw.ids.map(String) : [],
    query: typeof raw.query === "string" && raw.query !== "" ? raw.query : null,
  };
}

export async function writeSubset(root: string, spec: SubsetSpec | null): Promise<void> {
  const path = join(root, ".WenHuo", SUBSET);
  if (spec === null) {
    await writeFile(path, "", "utf8").catch(() => undefined);
    const { rm } = await import("node:fs/promises");
    await rm(path, { force: true });
    return;
  }
  await writeFile(path, `${JSON.stringify(spec, null, 2)}\n`, "utf8");
}

export function matchesSubset(
  spec: SubsetSpec,
  note: { path: string; id: string | null; body: string }
): boolean {
  if (spec.prefixes.length > 0) {
    const hit = spec.prefixes.some((prefix) => note.path.startsWith(prefix));
    if (!hit) return false;
  }
  if (spec.ids.length > 0) {
    if (note.id === null || !spec.ids.includes(note.id)) return false;
  }
  if (spec.query !== null && !note.body.includes(spec.query)) return false;
  return spec.prefixes.length > 0 || spec.ids.length > 0 || spec.query !== null;
}
