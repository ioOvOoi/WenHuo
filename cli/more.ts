/**
 * 过载、子集、来源回跳、画框、忘记与召回。
 * 阅读路径不调用模型，也不访问外网。推迟只追加 postpone 事件。
 * 导入、改写、媒体断点和沿链接展开交给核心外面的 AI，不在这里做。
 */

import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { addDays, dayKey, daysBetween } from "../core/day.ts";
import { drawPage } from "../core/draw.ts";
import {
  autoPostponeTargets,
  batchPostponeTargets,
  spreadOffsets,
  type LoadItem,
} from "../core/overload.ts";
import { imageStem, renderBoxes, sidecarPath, type Box } from "../core/occlusion.ts";
import { readReference } from "../core/reference.ts";
import { childrenOf } from "../core/tree.ts";
import {
  DEFAULT_PRIORITY,
  kindOf,
  type Note,
  type NoteId,
  type TopicState,
} from "../core/types.ts";
import {
  commandExtract,
  ensureId,
  findNote,
  queueFor,
  stamp,
  syncNote,
} from "./commands.ts";
import { openDrawServer } from "./draw-server.ts";
import { emitJson, isJson, out } from "./render.ts";
import {
  CliError,
  appendEvent,
  loadLibrary,
  requireRoot,
  type LoadedLibrary,
} from "./store.ts";

function today(): string {
  return dayKey(Date.now());
}

function postponedToday(library: LoadedLibrary, day: string): Set<string> {
  const ids = new Set<string>();
  for (const event of library.events) {
    if (event.kind === "postpone" && dayKey(event.at) === day) ids.add(event.id);
  }
  return ids;
}

function loadItems(library: LoadedLibrary): LoadItem[] {
  const items: LoadItem[] = [];
  for (const note of library.notes) {
    if (note.id === null) continue;
    const card = library.projection.cards.get(note.id);
    if (card) {
      items.push({
        id: note.id,
        path: note.path,
        priority: card.priority,
        due: card.due,
        retired: card.retired,
        held: false,
      });
      continue;
    }
    const state = library.projection.states.get(note.id);
    items.push({
      id: note.id,
      path: note.path,
      priority: state?.priority ?? DEFAULT_PRIORITY,
      due: state?.due ?? null,
      retired: state?.retired ?? false,
      held: state?.held ?? false,
    });
  }
  return items;
}

async function keptPaths(root: string, library: LoadedLibrary): Promise<Set<string>> {
  const { entries } = await queueFor(root, library);
  return new Set(entries.map((entry) => entry.path));
}

interface Planned {
  readonly id: string;
  readonly path: string;
  readonly days: number;
  readonly due: string;
}

function wantsWrite(flags: { yes?: boolean; dryRun?: boolean }): boolean {
  if (flags.yes === true && flags.dryRun === true) {
    throw new CliError(
      "批量推迟不能同时加 --yes 和 --dry-run。不加 --yes 就是只列出，不写流水。"
    );
  }
  return flags.yes === true;
}

async function postponeAll(
  root: string,
  library: LoadedLibrary,
  targets: readonly LoadItem[],
  daysFor: (item: LoadItem, index: number) => number,
  dryRun: boolean
): Promise<Planned[]> {
  const planned: Planned[] = [];
  let at = stamp(library);
  for (const [index, item] of targets.entries()) {
    const days = Math.max(1, Math.round(daysFor(item, index)));
    const due = addDays(item.due ?? today(), days);
    planned.push({ id: item.id, path: item.path, days, due });
    if (dryRun) continue;
    await appendEvent(root, { kind: "postpone", at, id: item.id, days });
    at += 1;
    await syncNote(root, item.path, due, item.priority, {
      priorityAlways: library.events.some(
        (event) => event.kind === "priority" && event.id === item.id
      ),
    });
  }
  return planned;
}

function reportPostpone(
  planned: readonly Planned[],
  skipped: number,
  written: boolean,
  extra: Record<string, unknown>
): number {
  const payload = {
    ...extra,
    dryRun: !written,
    written,
    postponed: planned,
    skipped,
  };
  if (isJson()) {
    emitJson(payload);
    return 0;
  }
  const verb = written ? "已推迟" : "将推迟";
  out(`${verb} ${planned.length} 条。跳过 ${skipped} 条今天要读或优先级更高的。`);
  for (const item of planned) out(`  ${item.path}　+${item.days} 天　下次 ${item.due}`);
  if (!written) out("\n加 --yes 才写入。");
  return 0;
}

export async function commandAutoPostpone(
  cwd: string,
  flags: { root?: string; below?: number; days?: number; dryRun?: boolean; yes?: boolean } = {}
): Promise<number> {
  const write = wantsWrite(flags);
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const day = today();
  const below = flags.below ?? 50;
  const days = flags.days ?? 1;
  if (!Number.isFinite(below) || below < 0 || below > 100) {
    throw new CliError("--below 取 0 到 100。数字越小越先读，小于它的不推迟。");
  }
  if (!Number.isFinite(days) || days < 1) throw new CliError("推迟的天数至少是 1。");
  const kept = await keptPaths(root, library);
  const already = postponedToday(library, day);
  const items = loadItems(library);
  const targets = autoPostponeTargets(items, kept, day, below, already);
  const overdue = items.filter(
    (item) =>
      !item.retired && !item.held && item.due !== null && item.due < day
  );
  const planned = await postponeAll(root, library, targets, () => days, !write);
  return reportPostpone(planned, overdue.length - targets.length, write, {
    below,
    days: Math.round(days),
  });
}

export async function commandMercy(
  cwd: string,
  flags: { root?: string; days?: number; dryRun?: boolean; yes?: boolean } = {}
): Promise<number> {
  const write = wantsWrite(flags);
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const day = today();
  const span = flags.days ?? 0;
  if (!Number.isFinite(span) || span < 1) {
    throw new CliError("wh mercy --days N：把积压铺到接下来的 N 天，N 至少是 1。");
  }
  const kept = await keptPaths(root, library);
  const already = postponedToday(library, day);
  const backlog = loadItems(library)
    .filter((item) => {
      if (item.retired || item.held) return false;
      if (kept.has(item.path) || already.has(item.id)) return false;
      return item.due !== null && item.due <= day;
    })
    .sort((a, b) => {
      if (a.due !== b.due) return (a.due ?? "") < (b.due ?? "") ? -1 : 1;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.path < b.path ? -1 : 1;
    });
  const offsets = spreadOffsets(backlog.length, span);
  const planned = await postponeAll(
    root,
    library,
    backlog,
    (item, index) => {
      const target = addDays(day, offsets[index] ?? 1);
      return Math.max(1, daysBetween(item.due ?? day, target));
    },
    !write
  );
  const skipped = loadItems(library).filter(
    (item) => item.due !== null && item.due <= day && !backlog.some((hit) => hit.id === item.id)
  ).length;
  return reportPostpone(planned, skipped, write, {
    days: Math.round(span),
  });
}

export interface BatchFlags {
  readonly root?: string;
  readonly path?: string;
  readonly below?: number;
  readonly days?: number;
  readonly strand?: string;
  readonly tier?: string;
  readonly due?: boolean;
  readonly leech?: boolean;
  readonly dryRun?: boolean;
  readonly yes?: boolean;
}

export async function commandPostponeBatch(
  cwd: string,
  flags: BatchFlags
): Promise<number> {
  const write = wantsWrite(flags);
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const day = today();
  const days = flags.days ?? 1;
  if (!Number.isFinite(days) || days < 1) throw new CliError("推后的天数至少是 1。");
  const kept = await keptPaths(root, library);
  let strandIds: Set<string> | undefined;
  if (flags.strand) {
    strandIds = new Set(
      [...library.projection.states.values()]
        .filter((state) => state.strand === flags.strand)
        .map((state) => state.id)
    );
  }
  let targets = batchPostponeTargets(loadItems(library), kept, day, {
    ...(flags.path ? { prefix: flags.path.replace(/\\/g, "/") } : {}),
    ...(flags.below === undefined ? {} : { below: flags.below }),
    ...(strandIds ? { strandIds } : {}),
  });
  if (flags.tier) {
    targets = targets.filter((item) => tierOf(library, item.id) === flags.tier);
  }
  if (flags.due) {
    targets = targets.filter((item) => item.due === null || item.due <= day);
  }
  if (flags.leech) {
    targets = targets.filter((item) => library.projection.cards.get(item.id)?.leech === true);
  }
  const planned = await postponeAll(root, library, targets, () => days, !write);
  return reportPostpone(planned, kept.size, write, {
    days: Math.round(days),
    below: flags.below ?? null,
  });
}

function tierOf(library: LoadedLibrary, id: string): string | null {
  const card = library.projection.cards.get(id);
  const state = library.projection.states.get(id);
  if (card?.retired || state?.retired) return "drop";
  if (state?.held) return "later";
  if (state?.lead) return "now";
  if (state?.readableFrom && state.readableFrom > today()) return "week";
  if (state) return "today";
  return null;
}

export async function commandSubset(
  cwd: string,
  flags: {
    root?: string;
    path?: string;
    parent?: string;
    search?: string;
    mode?: string;
    clear?: boolean;
  } = {}
): Promise<number> {
  const { readSubset, writeSubset, matchesSubset } = await import("../core/session.ts");
  const root = flags.root ? flags.root : await requireRoot(cwd);
  let library = await loadLibrary(root);
  if (flags.clear) {
    await writeSubset(root, null);
    if (isJson()) emitJson({ mode: null, count: 0, paths: [], query: null, cleared: true });
    else out("子集已清除。wh next 回到整库。");
    return 0;
  }
  const mode = flags.mode === "all" ? "all" : "outstanding";
  if (flags.mode !== undefined && flags.mode !== "all" && flags.mode !== "outstanding") {
    throw new CliError("--mode 是 outstanding 或 all。");
  }
  const prefixes = flags.path ? [flags.path.replace(/\\/g, "/")] : [];
  let ids: string[] = [];
  if (flags.parent) {
    const note = findNote(library, flags.parent);
    await ensureId(root, library, note);
    library = await loadLibrary(root);
    const refreshed = findNote(library, flags.parent);
    if (refreshed.id === null) throw new CliError("这篇还没有 id。");
    ids = descendantIds(library.projection.states, refreshed.id);
  }
  const query = flags.search ?? null;
  if (prefixes.length === 0 && ids.length === 0 && query === null) {
    const current = await readSubset(root);
    if (!current) {
      throw new CliError("要给 --path、--parent 或 --search。清除用 --clear。");
    }
    const paths = library.notes.filter((note) => matchesSubset(current, note)).map((n) => n.path);
    if (isJson()) {
      emitJson({
        mode: current.mode,
        count: paths.length,
        paths,
        query: current.query,
        cleared: false,
      });
    } else out(`当前子集 ${current.mode}，${paths.length} 篇。`);
    return 0;
  }
  const spec = { mode, prefixes, ids, query } as const;
  await writeSubset(root, spec);
  const paths = library.notes.filter((note) => matchesSubset(spec, note)).map((n) => n.path);
  if (isJson()) emitJson({ mode, count: paths.length, paths, query, cleared: false });
  else out(`子集 ${mode}：${paths.length} 篇。之后 wh next 只从这里取，直到 wh subset --clear。`);
  return 0;
}

function descendantIds(
  states: ReadonlyMap<NoteId, TopicState>,
  id: NoteId
): string[] {
  const outIds: string[] = [];
  const stack = [id];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (seen.has(current)) continue;
    seen.add(current);
    outIds.push(current);
    for (const child of childrenOf(states, current)) stack.push(child.id);
  }
  return outIds;
}

interface BrowseNote {
  readonly id: string | null;
  readonly path: string;
  readonly due: string | null;
  readonly priority: number;
  readonly strand: string | null;
  readonly tier: string | null;
  readonly leech: boolean;
  readonly category: string;
}

export async function commandBrowse(
  cwd: string,
  flags: {
    root?: string;
    due?: boolean;
    leech?: boolean;
    strand?: string;
    tier?: string;
  } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const day = today();
  const notes: BrowseNote[] = [];
  for (const note of library.notes) {
    const state = note.id === null ? undefined : library.projection.states.get(note.id);
    const card = note.id === null ? undefined : library.projection.cards.get(note.id);
    const tier = note.id === null ? null : tierOf(library, note.id);
    const due = card?.due ?? state?.due ?? null;
    const leech = card?.leech ?? false;
    if (flags.due && (state?.retired || card?.retired || state?.held)) continue;
    if (flags.due && due !== null && due > day) continue;
    if (flags.leech && !leech) continue;
    if (flags.strand && state?.strand !== flags.strand) continue;
    if (flags.tier && tier !== flags.tier) continue;
    notes.push({
      id: note.id,
      path: note.path,
      due,
      priority: card?.priority ?? state?.priority ?? DEFAULT_PRIORITY,
      strand: state?.strand ?? null,
      tier,
      leech,
      category: card ? "card" : state ? kindOf(state) : "article",
    });
  }
  notes.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const filter = {
    due: flags.due === true,
    leech: flags.leech === true,
    strand: flags.strand ?? null,
    tier: flags.tier ?? null,
  };
  if (isJson()) {
    emitJson({ filter, notes });
    return 0;
  }
  out(`共 ${notes.length} 篇。`);
  for (const note of notes) {
    out(
      `  ${note.path}　${note.category}　优先级 ${note.priority}　${note.tier ?? "未分诊"}　${note.leech ? "顽固" : ""}`
    );
  }
  return 0;
}

export async function commandTree(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const byId = new Map<string, Note>();
  for (const note of library.notes) if (note.id) byId.set(note.id, note);
  const childIds = new Map<string, string[]>();
  const rooted = new Set<string>();
  for (const state of library.projection.states.values()) {
    if (state.parent === null || !byId.has(state.parent)) continue;
    const list = childIds.get(state.parent) ?? [];
    list.push(state.id);
    childIds.set(state.parent, list);
    rooted.add(state.id);
  }
  const seen = new Set<string>();
  interface TreeNode {
    id: string | null;
    path: string;
    children: TreeNode[];
  }
  const nodeOf = (id: string): TreeNode => {
    if (seen.has(id)) return { id, path: byId.get(id)?.path ?? id, children: [] };
    seen.add(id);
    const children = (childIds.get(id) ?? []).map((child) => nodeOf(child));
    return { id, path: byId.get(id)?.path ?? id, children };
  };
  const roots: TreeNode[] = [];
  for (const note of library.notes) {
    if (note.id === null) {
      roots.push({ id: null, path: note.path, children: [] });
      continue;
    }
    if (rooted.has(note.id)) continue;
    roots.push(nodeOf(note.id));
  }
  if (isJson()) {
    emitJson({ roots });
    return 0;
  }
  const walk = (nodes: TreeNode[], indent: string): void => {
    for (const node of nodes) {
      out(`${indent}${node.path}`);
      walk(node.children, `${indent}  `);
    }
  };
  walk(roots, "");
  return 0;
}

export async function commandStats(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const day = today();
  const { entries } = await queueFor(root, library);
  let done = 0;
  for (const event of library.events) {
    if (event.kind === "read" && event.day === day) done += 1;
    if (event.kind === "grade" && dayKey(event.at) === day) done += 1;
  }
  let due = 0;
  for (const item of loadItems(library)) {
    if (item.retired || item.held) continue;
    if (item.due === null || item.due <= day) due += 1;
  }
  const leeches = [...library.projection.cards.values()].filter(
    (card) => card.leech && !card.retired
  ).length;
  const used = new Map<string, number>();
  for (const entry of entries) {
    if (entry.id === null) continue;
    const strand = library.projection.states.get(entry.id)?.strand;
    if (!strand) continue;
    used.set(strand, (used.get(strand) ?? 0) + 1);
  }
  const strands = [...library.projection.strands.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([name, quota]) => ({ name, quota, used: used.get(name) ?? 0 }));
  const payload = { today: day, due, queued: entries.length, done, leeches, strands };
  if (isJson()) {
    emitJson(payload);
    return 0;
  }
  out(`今天 ${day}`);
  out(`到期 ${due}　队列里 ${entries.length}　今天完成 ${done}　顽固 ${leeches}`);
  for (const strand of strands) {
    out(`线 ${strand.name}　配额 ${strand.quota}　今天已进队列 ${strand.used}`);
  }
  return 0;
}

export async function commandForget(
  cwd: string,
  target: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  const id = await ensureId(root, library, note);
  await appendEvent(root, { kind: "forget", at: stamp(library), id });
  const state = library.projection.states.get(id);
  await syncNote(root, note.path, null, state?.priority ?? DEFAULT_PRIORITY, {
    priorityAlways: library.events.some(
      (event) => event.kind === "priority" && event.id === id
    ),
  });
  if (isJson()) emitJson({ id, path: note.path, retired: state?.retired ?? false, due: null, tail: true });
  else out(`已忘记：${note.path}。记忆清了，排到同优先级末尾。要回到队列用 wh remember。`);
  return 0;
}

export async function commandRemember(
  cwd: string,
  target: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  const id = await ensureId(root, library, note);
  const from = today();
  await appendEvent(root, { kind: "remember", at: stamp(library), id, from });
  if (isJson()) emitJson({ id, path: note.path, retired: false, from });
  else out(`已召回：${note.path}。从 ${from} 起可以再读。id 没变。`);
  return 0;
}

function clueOf(body: string): string | null {
  const cloze = /\{\{c\d+::([\s\S]*?)\}\}/.exec(body);
  const answer = cloze?.[1]?.trim();
  if (answer && answer.length >= 2) return answer.slice(0, 40);
  const quote = /^>\s*(.+)$/m.exec(body);
  const quoted = quote?.[1]?.trim().replace(/^=+/, "").replace(/=+$/, "");
  if (quoted && quoted.length >= 2) return quoted.slice(0, 40);
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (
      trimmed === "" ||
      trimmed.startsWith("标题：") ||
      trimmed.startsWith("出处：") ||
      trimmed.startsWith("来源：") ||
      trimmed.startsWith("拆") ||
      trimmed.startsWith("遮挡") ||
      trimmed.startsWith(">") ||
      trimmed.startsWith("---") ||
      trimmed.startsWith("wh")
    ) {
      continue;
    }
    return trimmed.slice(0, 40);
  }
  return null;
}

export async function commandOrigin(
  cwd: string,
  target?: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = target ? findNote(library, target) : currentFrom(library);
  if (note.id === null) throw new CliError("这篇还没有 id，没有可回的父条目。");
  const state = library.projection.states.get(note.id);
  const card = library.projection.cards.get(note.id);
  const parentId = card?.parent ?? state?.parent ?? null;
  if (parentId === null) throw new CliError("这篇没有父条目，不能回源。");
  const parent = library.notes.find((candidate) => candidate.id === parentId);
  if (!parent) throw new CliError("父笔记不在库里。");
  const parentFile = await readFile(join(root, parent.path), "utf8");
  const clue = clueOf(note.body);
  const lines = parentFile.split(/\r?\n/);
  const index = clue === null ? -1 : lines.findIndex((line) => line.includes(clue));
  const line = index === -1 ? 1 : index + 1;
  const ref = readReference(note.body);
  if (isJson()) {
    emitJson({
      id: note.id,
      path: note.path,
      parent: parentId,
      parentPath: parent.path,
      line,
      title: ref.title,
      source: ref.source,
    });
    return 0;
  }
  out(`${parent.path} 第 ${line} 行`);
  if (ref.title) out(`标题：${ref.title}`);
  if (ref.source) out(`出处：${ref.source}`);
  return 0;
}

function currentFrom(library: LoadedLibrary): Note {
  const day = today();
  let id: string | null = null;
  for (const event of library.events) {
    if (event.kind === "show" && event.day === day) id = event.id;
    if (event.kind === "read" && event.day === day) id = event.id;
  }
  if (id === null) throw new CliError("先打开一篇笔记，或 wh origin <笔记>。");
  const note = library.notes.find((candidate) => candidate.id === id);
  if (!note) throw new CliError("刚看的笔记不在库里。");
  return note;
}

export async function commandDraw(
  cwd: string,
  imageArg: string,
  flags: { root?: string; htmlOnly?: boolean } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const image = imageArg.replace(/\\/g, "/").replace(/^\.\//, "");
  try {
    const info = await stat(join(root, image));
    if (!info.isFile()) throw new CliError(`库里找不到这张图片：${image}`);
  } catch (error) {
    if (error instanceof CliError) throw error;
    throw new CliError(`库里找不到这张图片：${image}`);
  }
  let boxes: Box[] = [];
  try {
    const { parseBoxes } = await import("../core/occlusion.ts");
    boxes = parseBoxes(await readFile(join(root, sidecarPath(image)), "utf8"));
  } catch {
    boxes = [];
  }
  const bytes = await readFile(join(root, image));
  const ext = extname(image).slice(1).toLowerCase() || "png";
  const mime = ext === "jpg" ? "jpeg" : ext;
  const page = drawPage(`data:image/${mime};base64,${bytes.toString("base64")}`, boxes);
  if (page.includes("http")) {
    throw new CliError("画框页里出现了不该有的外链。");
  }
  const stem = imageStem(image);
  const html = join(".WenHuo", "preview", `${stem}-draw.html`).replace(/\\/g, "/");
  await mkdir(join(root, ".WenHuo", "preview"), { recursive: true });
  await writeFile(join(root, html), page, "utf8");
  const sidecar = sidecarPath(image);
  if (flags.htmlOnly) {
    if (isJson()) emitJson({ image, html, path: sidecar, saved: false });
    else out(`画框页已写入 ${html}。要写回 json，去掉 --html-only，在浏览器里保存。`);
    return 0;
  }
  const server = await openDrawServer({
    html: page,
    onSave: async (next) => {
      await writeFile(join(root, sidecar), renderBoxes(next), "utf8");
    },
  });
  process.stderr.write(`画框页只在本机：${server.url}\n保存后服务会停。\n`);
  await server.closed;
  if (isJson()) emitJson({ image, html, path: sidecar, saved: true });
  else out(`已写回 ${sidecar}`);
  return 0;
}

export async function commandMark(
  cwd: string,
  target: string,
  flags: { root?: string; text?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  const selection = flags.text ?? "";
  if (selection.trim() === "") throw new CliError("wh mark 需要 --text 选区原文。");
  const absolute = join(root, note.path);
  const before = await readFile(absolute, "utf8");
  const wrapped = `==${selection}==`;
  let after = before;
  let marked = false;
  if (!before.includes(wrapped)) {
    const at = before.indexOf(selection);
    if (at < 0) throw new CliError("正文里没有这段选区。");
    after = `${before.slice(0, at)}==${selection}==${before.slice(at + selection.length)}`;
    marked = true;
    await writeFile(absolute, after, "utf8");
  }
  const sink = { created: [] as string[], cards: [] as string[] };
  const code = await commandExtract(cwd, note.path, { root, sink });
  if (code !== 0) return code;
  if (isJson()) {
    emitJson({ path: note.path, marked, created: sink.created, cards: sink.cards });
    return 0;
  }
  out(marked ? `已把选区包成高亮并摘录：${note.path}` : `选区本来就是高亮：${note.path}`);
  for (const path of sink.created) out(`  ${path}`);
  return 0;
}
