/**
 * 阶段 1 的命令实现。每条命令落到 core 的现成函数上，不在这里发明领域逻辑。
 */

import { randomBytes } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { addDays, dayKey } from "../core/day.ts";
import {
  findReadPoint,
  MarkerError,
  normalizeQuoted,
  parseHighlights,
  writeReadPoint,
  type ReadPointMark,
} from "../core/markers.ts";
import { idLine, splitLines, splitNote, writeId } from "../core/frontmatter.ts";
import type { Event } from "../core/journal.ts";
import { buildQueue, type QueueEntry } from "../core/queue.ts";
import { readTopic } from "../core/schedule.ts";
import { childrenOf, validateTree } from "../core/tree.ts";
import {
  DEFAULT_A_FACTOR,
  DEFAULT_QUOTA,
  initialState,
  kindOf,
  type NoteId,
  type Note,
} from "../core/types.ts";
import { renderBody, terminalWidth, useColor } from "./format.ts";
import { columns, emitJson, heading, isJson, out, raw } from "./render.ts";
import {
  CliError,
  initLibrary,
  loadLibrary,
  loadJournal,
  appendEvent,
  requireRoot,
  type LoadedLibrary,
} from "./store.ts";

function today(): string {
  return dayKey(Date.now());
}

function allIds(library: LoadedLibrary): Set<NoteId> {
  const ids = new Set<NoteId>();
  for (const note of library.notes) if (note.id) ids.add(note.id);
  for (const id of library.projection.states.keys()) ids.add(id);
  return ids;
}

function newId(taken: ReadonlySet<NoteId>): NoteId {
  for (;;) {
    const id = randomBytes(4).toString("hex");
    if (!taken.has(id)) return id;
  }
}

function findNote(library: LoadedLibrary, target: string): Note {
  const wanted = target.replace(/\\/g, "/").replace(/^\.\//, "");
  const exact = library.notes.find((note) => note.path === wanted);
  if (exact) return exact;
  const byName = library.notes.filter(
    (note) => basename(note.path) === basename(wanted)
  );
  if (byName.length === 1) return byName[0] as Note;
  if (byName.length > 1) {
    throw new CliError(
      `有 ${byName.length} 篇同名笔记，请写完整路径：${byName.map((n) => n.path).join("、")}`
    );
  }
  throw new CliError(`库里找不到这篇笔记：${target}`);
}

/** 认领：没有 id 就地写一行。只写文件，不记事件。 */
async function ensureId(
  root: string,
  library: LoadedLibrary,
  note: Note
): Promise<NoteId> {
  if (note.id !== null) return note.id;
  const id = newId(allIds(library));
  const absolute = join(root, note.path);
  const text = await readFile(absolute, "utf8");
  await writeFile(absolute, writeId(text, id), "utf8");
  return id;
}

export async function commandInit(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : cwd;
  const { created } = await initLibrary(root);
  if (isJson()) {
    emitJson({ root, created });
    return 0;
  }
  out(`文火库已就绪：${root}`);
  if (created.length > 0) out(`新建：${created.join("、")}`);
  return 0;
}

export interface QueueFlags {
  readonly root?: string;
  readonly limit?: number;
}

export async function commandQueue(
  cwd: string,
  flags: QueueFlags
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const result = await queueFor(root, library);
  const day = today();
  const entries = flags.limit
    ? result.entries.slice(0, flags.limit)
    : result.entries;
  const fresh = result.fresh;

  if (isJson()) {
    emitJson({
      today: day,
      quota: DEFAULT_QUOTA,
      entries: entries.map((entry) => ({
        id: entry.id,
        path: entry.path,
        category: entry.category,
        priority: entry.priority,
        due: entry.due,
      })),
      deferred: result.deferred,
    });
    return 0;
  }

  heading(
    `今日队列 ${day}　文章 ${DEFAULT_QUOTA.article} / 切片 ${DEFAULT_QUOTA.slice} / 总量 ${DEFAULT_QUOTA.total}`
  );
  if (fresh.size > 0) out(`今天才切的 ${fresh.size} 片，明天才入队。`);
  if (entries.length === 0) {
    out("（空）今天没有该读的东西。");
    return 0;
  }
  columns(
    entries.map((entry) => {
      const kind = entry.category === "article" ? "文章" : "切片";
      const due = entry.due === null ? "未读" : `到期 ${entry.due}`;
      return [`${kind}  ${entry.path}`, `P${entry.priority}  ${due}`] as const;
    })
  );
  const deferred = result.deferred.article + result.deferred.slice;
  if (deferred > 0) out(`\n另有 ${deferred} 条超出上限，顺延。`);
  return 0;
}

function problemKind(problem: string): string {
  if (problem.includes("非法日期")) return "非法日期";
  if (problem.includes("不是合法 JSON") || problem.includes("最后一行不完整"))
    return "坏行";
  return "流水";
}

/** 非法日期的问题里只有 id。库里能对上笔记时，把路径补进同一句。 */
function attachNotePath(detail: string, notes: readonly Note[]): string {
  const match = /笔记 (\S+) 的 day/.exec(detail);
  if (!match) return detail;
  const id = match[1];
  const note = notes.find((item) => item.id === id);
  if (!note) return detail;
  return detail.replace(`笔记 ${id}`, `笔记 ${note.path}（${id}）`);
}

export async function commandDoctor(
  cwd: string,
  flags: { root?: string }
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const findings: Array<{ kind: string; detail: string }> = [];

  for (const problem of library.problems) {
    const detail = attachNotePath(problem, library.notes);
    findings.push({ kind: problemKind(detail), detail });
  }

  const byId = new Map<NoteId, string[]>();
  for (const note of library.notes) {
    if (note.id === null) continue;
    const paths = byId.get(note.id) ?? [];
    paths.push(note.path);
    byId.set(note.id, paths);
  }
  for (const [id, paths] of byId) {
    if (paths.length > 1) {
      findings.push({
        kind: "重复 id",
        detail: `${id} 出现在 ${paths.join("、")}`,
      });
    }
  }

  for (const problem of validateTree(library.projection.states)) {
    findings.push({ kind: "树", detail: `${problem.id}：${problem.message}` });
  }

  for (const id of library.projection.states.keys()) {
    if (!byId.has(id)) {
      findings.push({
        kind: "已消失",
        detail: `${id} 在流水里有状态，但库里找不到带这个 id 的笔记`,
      });
    }
  }

  const unclaimed = library.notes.filter((note) => note.id === null).length;
  const articles = [...library.projection.states.values()].filter(
    (s) => kindOf(s) === "article"
  ).length;
  const slices = library.projection.states.size - articles;

  if (isJson()) {
    emitJson({
      root,
      notes: library.notes.length,
      unclaimed,
      articles,
      slices,
      findings,
    });
    return findings.length === 0 ? 0 : 1;
  }

  heading(`体检 ${root}`);
  columns([
    ["笔记", String(library.notes.length)],
    ["已认领", String(library.notes.length - unclaimed)],
    ["未认领", String(unclaimed)],
    ["文章", String(articles)],
    ["切片", String(slices)],
  ]);
  if (findings.length === 0) {
    out("\n没有发现问题。");
    return 0;
  }
  out("");
  columns(findings.map((f) => [f.kind, f.detail] as const));
  return 1;
}

export async function commandRead(
  cwd: string,
  target: string,
  flags: { root?: string }
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  await readOnce(root, library, note);
  return 0;
}

/** 读一轮：认领、写 read 事件、打印正文。读与 next 共用。 */
async function readOnce(
  root: string,
  library: LoadedLibrary,
  note: Note
): Promise<void> {
  const id = await ensureId(root, library, note);
  const state = library.projection.states.get(id) ?? initialState(id);
  const day = today();
  const { state: next, intervalBefore } = readTopic(
    state,
    day,
    DEFAULT_A_FACTOR
  );
  await appendEvent(root, {
    kind: "read",
    at: Date.now(),
    id,
    day,
    intervalBefore,
  });

  if (isJson()) {
    emitJson({
      id,
      path: note.path,
      day,
      reps: next.reps,
      due: next.due,
      intervalDays: next.intervalDays,
    });
    return;
  }
  out(
    `# ${note.path}　第 ${next.reps} 轮，下次 ${next.due}（${next.intervalDays} 天后）`
  );
  const shown = renderBody(bodyFromReadPoint(note.body), {
    width: terminalWidth(),
    color: useColor(process.stdout),
  });
  if (shown !== "") raw(`${shown}\n`);
}

/** 从阅读点那一行之后开始打。没有阅读点就从头打（ADR 0042）。 */
function bodyFromReadPoint(body: string): string {
  const mark = findReadPoint(body);
  return mark === null ? body : body.slice(mark.end);
}

/** 今天的队列与新鲜切片，供 next 与 queue 共用。 */
async function queueFor(
  root: string,
  library: LoadedLibrary
): Promise<{
  entries: readonly QueueEntry[];
  fresh: Set<NoteId>;
  deferred: { article: number; slice: number };
}> {
  const day = today();
  const readToday = await readTodayIds(root, day);
  const fresh = new Set<NoteId>();
  for (const [id, bornDay] of library.projection.born) {
    if (bornDay === day) fresh.add(id);
  }
  const built = buildQueue({
    notes: library.notes,
    states: library.projection.states,
    today: day,
    quota: DEFAULT_QUOTA,
    readToday,
    fresh,
  });
  return { entries: built.entries, deferred: built.deferred, fresh };
}

/** `wh next`：读队列第一条，不用打路径。 */
export async function commandNext(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const { entries } = await queueFor(root, library);
  const head = entries[0];
  if (!head) throw new CliError("今天没有该读的了。");
  const note = library.notes.find((candidate) => candidate.path === head.path);
  if (!note) throw new CliError(`队列里的笔记不见了：${head.path}`);
  await readOnce(root, library, note);
  return 0;
}

/** 今天最后读的那篇——`cut` / `done` / `later` 的作用对象。 */
function currentNote(library: LoadedLibrary): Note {
  const day = today();
  let current: NoteId | null = null;
  for (const event of library.events) {
    if (event.kind === "read" && event.day === day) current = event.id;
  }
  if (current === null) {
    throw new CliError("今天还没读任何东西。先运行 wh next。");
  }
  const note = library.notes.find((candidate) => candidate.id === current);
  if (!note) throw new CliError(`刚读的笔记不在库里了：${current}`);
  return note;
}

/** `wh cut`：切刚读那篇的高亮。 */
export async function commandCut(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = currentNote(library);
  return commandExtract(cwd, note.path, { root });
}

/** `wh done`：了结刚读那篇。 */
export async function commandDone(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = currentNote(library);
  return commandRetire(cwd, note.path, { root });
}

/** `wh later [n]`：把刚读那篇推到 n 天后（默认 1）。不记欠账。 */
export async function commandLater(
  cwd: string,
  days = 1,
  flags: { root?: string } = {}
): Promise<number> {
  if (!Number.isFinite(days) || days < 1)
    throw new CliError("推后的天数至少是 1。");
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = currentNote(library);
  const id = note.id;
  if (id === null) throw new CliError(`这篇还没有 id：${note.path}`);
  const rounded = Math.round(days);
  await appendEvent(root, {
    kind: "postpone",
    at: Date.now(),
    id,
    days: rounded,
  });
  const state = library.projection.states.get(id) ?? initialState(id);
  const due = state.due === null ? null : addDays(state.due, rounded);
  if (isJson()) {
    emitJson({ id, path: note.path, days: rounded, due });
    return 0;
  }
  out(
    `已推后 ${rounded} 天：${note.path}${due === null ? "" : `　下次 ${due}`}`
  );
  return 0;
}

export async function commandPoint(
  cwd: string,
  target: string,
  flags: { at?: number; root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  const absolute = join(root, note.path);
  const before = await readFile(absolute, "utf8");
  // 行号按文件算，与编辑器里看到的一致（nvim 传的就是 buffer 行号）。
  const bodyStart = before.length - splitNote(before).body.length;
  // 先把行号校验完，越界就一个字节也不写。
  const offset =
    flags.at === undefined ? undefined : offsetOfLine(before, flags.at);
  if (offset !== undefined && offset < bodyStart) {
    throw new CliError("阅读点只能记在正文里，frontmatter 那几行不算。");
  }
  let after: string;
  try {
    after = writeReadPoint(before, offset);
  } catch (error) {
    if (error instanceof MarkerError) throw new CliError(error.message);
    throw error;
  }
  if (after !== before) await writeFile(absolute, after, "utf8");
  const line = lineOfOffset(after, findReadPoint(after));
  // 阅读点在正文里，不写流水，也就不给笔记抢分配 id（ADR 0042）。
  if (isJson()) emitJson({ line, path: note.path });
  else out(`阅读点已记：${note.path} 第 ${line} 行`);
  return 0;
}

/** 行数，与 findReadPoint 的视角一致。 */
function lineCount(text: string): number {
  return splitLines(text).length;
}

/** 1 起的行号变成字符偏移，落在那一行的行首。 */
function offsetOfLine(text: string, line: number): number {
  const total = lineCount(text);
  if (!Number.isInteger(line) || line < 1 || line > total + 1) {
    throw new CliError(`行号取 1 到 ${total + 1}。`);
  }
  const target = splitLines(text)[line - 1];
  return target === undefined ? text.length : target.start;
}

/** 标记落在第几行（1 起，按文件算）。找不到时退回第 1 行。 */
function lineOfOffset(text: string, mark: ReadPointMark | null): number {
  if (mark === null) return 1;
  const index = splitLines(text).findIndex((line) => line.start === mark.start);
  return index === -1 ? 1 : index + 1;
}

export async function commandPriority(
  cwd: string,
  target: string,
  value: number,
  flags: { yes?: boolean; root?: string } = {}
): Promise<number> {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new CliError("优先级取 0 到 100 之间的整数。");
  }
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const rounded = Math.round(value);

  // 目录形式：整批改。默认只报不写，要 --yes 才落盘。
  const directory = await asDirectory(root, target);
  if (directory !== null) {
    const members = library.notes.filter((note) =>
      note.path.startsWith(directory)
    );
    if (members.length === 0) {
      throw new CliError(`这个目录下没有笔记：${target}`);
    }
    if (!flags.yes) {
      if (isJson()) {
        emitJson({
          directory,
          priority: rounded,
          notes: members.map((note) => note.path),
          written: false,
        });
        return 0;
      }
      out(`将把 ${members.length} 篇的优先级改成 ${rounded}：`);
      for (const note of members) out(`  ${note.path}`);
      out("\n加 --yes 才写入。");
      return 0;
    }
    for (const note of members) {
      const id = await ensureId(root, library, note);
      await appendEvent(root, {
        kind: "priority",
        at: Date.now(),
        id,
        value: rounded,
      });
    }
    if (isJson()) {
      emitJson({
        directory,
        priority: rounded,
        notes: members.map((note) => note.path),
        written: true,
      });
      return 0;
    }
    out(`已把 ${members.length} 篇的优先级改成 ${rounded}。`);
    return 0;
  }

  const note = findNote(library, target);
  const id = await ensureId(root, library, note);
  await appendEvent(root, {
    kind: "priority",
    at: Date.now(),
    id,
    value: rounded,
  });
  if (isJson()) emitJson({ id, priority: rounded });
  else out(`优先级 ${rounded}：${note.path}`);
  return 0;
}

/** target 是不是库里一个真实存在的目录？是就返回带斜杠的统一前缀。 */
async function asDirectory(
  root: string,
  target: string
): Promise<string | null> {
  const relative = target
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\/+|\/+$/g, "");
  if (relative === "" || relative === ".") return "";
  try {
    const info = await stat(join(root, relative));
    return info.isDirectory() ? `${relative}/` : null;
  } catch {
    return null;
  }
}

export async function commandRetire(
  cwd: string,
  target: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  const id = await ensureId(root, library, note);
  await appendEvent(root, { kind: "retire", at: Date.now(), id });
  const state = library.projection.states.get(id);
  const kids = state ? childrenOf(library.projection.states, id) : [];
  if (isJson()) {
    emitJson({
      id,
      path: note.path,
      retired: true,
      children: kids.map((k) => k.id),
    });
  } else {
    out(`已了结：${note.path}`);
    if (kids.length > 0)
      out(`它下面还有 ${kids.length} 条子条目，子条目的父关系不会自动改。`);
  }
  return 0;
}

/**
 * 把一篇里所有还没切过的 `==高亮==` 各切成一片（ADR 0031）。
 *
 * 高亮是人自己打的，CLI 不改正文；重复运行不会重复切。
 */
export interface ExtractFlags {
  readonly one?: boolean;
  readonly dryRun?: boolean;
  readonly root?: string;
}

export async function commandExtract(
  cwd: string,
  target: string,
  flags: ExtractFlags = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  // --dry-run 只报不写（ADR 0031）：不认领、不写 wh id、不建切片、不记流水。
  // 真正要写时才认领，与「写命令碰到就地认领」一致。
  let parentId: NoteId | null = note.id;
  if (!flags.dryRun) parentId = await ensureId(root, library, note);

  const highlights = parseHighlights(note.body);
  if (highlights.length === 0) {
    throw new CliError(
      "这篇正文里没有 ==高亮==。先在 Obsidian 里把要切的话高亮起来。"
    );
  }

  // 已经切过的：任何子切片正文里已经逐字包含它。
  // 还没认领就没有子切片。
  const existing = new Set<string>();
  if (parentId !== null) {
    for (const child of childrenOf(library.projection.states, parentId)) {
      const childNote = library.notes.find(
        (candidate) => candidate.id === child.id
      );
      if (childNote) existing.add(childNote.body);
    }
  }
  const pending = highlights.filter((mark) => {
    const quoted = normalizeQuoted(mark.text);
    return ![...existing].some((body) => body.includes(quoted));
  });
  const chosen = flags.one ? pending.slice(0, 1) : pending;

  if (chosen.length === 0) {
    if (isJson()) {
      // 与下方同一套键。缺 dryRun 时，同一命令会有两套 --json。
      emitJson({
        parent: parentId,
        created: [],
        skipped: highlights.length,
        dryRun: false,
      });
    } else out(`这篇的 ${highlights.length} 处高亮都切过了。`);
    return 0;
  }

  const stem = basename(note.path, extname(note.path));
  const relativeFolder = join(dirname(note.path), stem);
  const created: string[] = [];
  const taken = allIds(library);

  for (const mark of chosen) {
    const id = newId(taken);
    taken.add(id);
    const relative = join(relativeFolder, `切片-${id}.md`).replace(/\\/g, "/");
    const quoted = normalizeQuoted(mark.text);
    const text = `---\n${idLine(id)}\n---\n\n${quoted}\n\n来源：[[${stem}]]\n`;
    created.push(relative);
    if (flags.dryRun) continue;
    if (parentId === null) throw new CliError(`这篇还没有 id：${note.path}`);
    await mkdir(join(root, relativeFolder), { recursive: true });
    await writeFile(join(root, relative), text, "utf8");
    await appendEvent(root, {
      kind: "extract",
      at: Date.now(),
      parent: parentId,
      child: id,
    });
  }

  if (isJson()) {
    emitJson({
      parent: parentId,
      created,
      skipped: highlights.length - chosen.length,
      dryRun: flags.dryRun ?? false,
    });
    return 0;
  }
  if (flags.dryRun) {
    out(`将要切 ${created.length} 片（未写入）：`);
  } else {
    out(`切了 ${created.length} 片：`);
  }
  for (const path of created) out(`  ${path}`);
  const skipped = highlights.length - chosen.length;
  if (skipped > 0) out(`跳过 ${skipped} 处已切过的。`);
  return 0;
}

/** 今天已经读过哪些 id。 */
async function readTodayIds(root: string, day: string): Promise<Set<NoteId>> {
  const ids = new Set<NoteId>();
  for (const event of (await loadJournal(root)).events) {
    if (event.kind === "read" && event.day === day) ids.add(event.id);
  }
  return ids;
}
