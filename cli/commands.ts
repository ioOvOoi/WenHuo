/**
 * 阶段 1 的命令实现。每条命令落到 core 的现成函数上，不在这里发明领域逻辑。
 */

import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import { dueCards } from "../core/cards.ts";
import { addDays, dayKey, daysBetween } from "../core/day.ts";
import { nextIntervalDays, nextMemory } from "../core/fsrs.ts";
import {
  clozeNumbers,
  concealClozes,
  findReadPoint,
  MarkerError,
  normalizeQuoted,
  parseHighlights,
  passageForCloze,
  revealCloze,
  revealClozes,
  writeReadPoint,
  type ReadPointMark,
} from "../core/markers.ts";
import {
  idLine,
  readProjection,
  splitLines,
  splitNote,
  writeId,
  writeProjection,
} from "../core/frontmatter.ts";
import type { Event, TriageTier } from "../core/journal.ts";
import {
  boxError,
  classifyMedia,
  embeddedImage,
  imageStem,
  occlusionCloze,
  occlusionHtml,
  parseBoxes,
  renderBoxes,
  sidecarPath,
  upsertBox,
  type Box,
} from "../core/occlusion.ts";
import { buildQueue, type QueueEntry } from "../core/queue.ts";
import { citation } from "../core/reference.ts";
import { matchesSubset, readSubset } from "../core/session.ts";
import { READ_GRADE, readTopic } from "../core/schedule.ts";
import { childrenOf, validateTree } from "../core/tree.ts";
import {
  DEFAULT_PRIORITY,
  DEFAULT_QUOTA,
  LEECH_LAPSES,
  initialState,
  kindOf,
  type CardCut,
  type CardState,
  type FlipFace,
  type Grade,
  type GradeResult,
  type NoteId,
  type Note,
  type ReviewFace,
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

export function allIds(library: LoadedLibrary): Set<NoteId> {
  const ids = new Set<NoteId>();
  for (const note of library.notes) if (note.id) ids.add(note.id);
  for (const id of library.projection.states.keys()) ids.add(id);
  return ids;
}

export function newId(taken: ReadonlySet<NoteId>): NoteId {
  for (;;) {
    const id = randomBytes(4).toString("hex");
    if (!taken.has(id)) return id;
  }
}

export function findNote(library: LoadedLibrary, target: string): Note {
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
export async function ensureId(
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

/**
 * 把流水里的到期日和优先级投影回 frontmatter（ADR 0036）。
 * 先有流水、后写文件。值没变就不碰文件。不写 stability / difficulty / reps。
 * priorityAlways：这次是人改了优先级，即使仍是缺省值 50 也写一行。
 */
export async function syncNote(
  root: string,
  notePath: string,
  due: string | null,
  priority: number,
  options: { priorityAlways?: boolean; warn?: boolean } = {}
): Promise<void> {
  const absolute = join(root, notePath);
  let before: string;
  try {
    before = await readFile(absolute, "utf8");
  } catch {
    return;
  }
  const current = readProjection(before);
  const patch: { due?: string | null; priority?: number } = {};
  if ((current.hasDue || due !== null) && current.due !== due) {
    patch.due = due;
    if (options.warn === true && current.hasDue) {
      const shown = due === null ? "（无）" : due;
      process.stderr.write(
        `警告：${notePath} 的 wh-due 与流水不一致，已按流水改成 ${shown}\n`
      );
    }
  }
  const trackPriority =
    options.priorityAlways === true ||
    current.hasPriority ||
    priority !== DEFAULT_PRIORITY;
  if (trackPriority && current.priority !== priority) {
    patch.priority = priority;
    if (options.warn === true && current.hasPriority) {
      process.stderr.write(
        `警告：${notePath} 的 wh-priority 与流水不一致，已按流水改成 ${priority}\n`
      );
    }
  }
  if (patch.due === undefined && patch.priority === undefined) return;
  const after = writeProjection(before, patch);
  if (after === before) return;
  await writeFile(absolute, after, "utf8");
}

/** 启动时按流水把不一致的投影写回去。未认领的笔记不动。 */
async function syncLibrary(
  root: string,
  library: LoadedLibrary
): Promise<void> {
  const explicit = new Set<NoteId>();
  for (const event of library.events) {
    if (event.kind === "priority") explicit.add(event.id);
  }
  for (const note of library.notes) {
    if (note.id === null) continue;
    const card = library.projection.cards.get(note.id);
    const state = library.projection.states.get(note.id);
    if (!card && !state) continue;
    const due = card ? card.due : (state?.due ?? null);
    const priority = card
      ? card.priority
      : (state?.priority ?? DEFAULT_PRIORITY);
    await syncNote(root, note.path, due, priority, {
      priorityAlways: explicit.has(note.id),
      warn: true,
    });
  }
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
  await syncLibrary(root, library);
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
    `今日队列 ${day}　文章 ${DEFAULT_QUOTA.article} / 切片 ${DEFAULT_QUOTA.slice} / 卡片 ${DEFAULT_QUOTA.card} / 总量 ${DEFAULT_QUOTA.total}`
  );
  if (fresh.size > 0) out(`今天才切的 ${fresh.size} 片，明天才入队。`);
  if (entries.length === 0) {
    out("（空）今天没有该读的东西。");
  } else {
    columns(
      entries.map((entry) => {
        const kind =
          entry.category === "article"
            ? "文章"
            : entry.category === "card"
              ? "卡片"
              : "切片";
        const due =
          entry.due === null
            ? entry.category === "card"
              ? "新卡"
              : "未读"
            : `到期 ${entry.due}`;
        return [
          `${kind}  ${entry.path}`,
          `P${entry.priority}  ${due}`,
        ] as const;
      })
    );
    const deferred =
      result.deferred.article + result.deferred.slice + result.deferred.card;
    if (deferred > 0) out(`\n另有 ${deferred} 条超出上限，顺延。`);
  }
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
  await syncLibrary(root, library);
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

  const leeches = [...library.projection.cards.values()]
    .filter((card) => card.leech && !card.retired)
    .map((card) => {
      const note = library.notes.find((item) => item.id === card.id);
      return note?.path ?? card.id;
    });

  const unclaimed = library.notes.filter((note) => note.id === null).length;
  const articles = [...library.projection.states.values()].filter(
    (s) => kindOf(s) === "article"
  ).length;
  const cardCount = library.projection.cards.size;
  const slices = library.projection.states.size - articles - cardCount;

  if (isJson()) {
    emitJson({
      root,
      notes: library.notes.length,
      unclaimed,
      articles,
      slices,
      cards: cardCount,
      leeches,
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
    ["卡片", String(cardCount)],
  ]);
  if (leeches.length > 0) {
    out(`\n顽固卡 ${leeches.length} 张（连续三次遗忘，只是提示）：`);
    for (const path of leeches) out(`  ${path}`);
  }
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
  if (library.projection.cards.has(id)) {
    throw new CliError(
      "这是卡片，不记阅读轮次。用 wh next 或 wh review 复习。"
    );
  }
  const state = library.projection.states.get(id) ?? initialState(id);
  const day = today();
  const { state: next, intervalBefore, elapsed } = readTopic(state, day);
  await appendEvent(root, {
    kind: "read",
    at: stamp(library),
    id,
    day,
    intervalBefore,
    elapsed,
    grade: READ_GRADE,
  });
  await syncNote(root, note.path, next.due, next.priority, {
    priorityAlways: library.events.some(
      (event) => event.kind === "priority" && event.id === id
    ),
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
  const shown = renderBody(visibleBody(note.body), {
    width: terminalWidth(),
    color: useColor(process.stdout),
  });
  if (shown !== "") raw(`${shown}\n`);
}

/**
 * 给人看的正文。有挖空时先遮住答案（ADR 0043），文件本身一个字节不动。
 * 标记坏了就原样打，并在 stderr 说明，不让这一轮阅读失败。
 */
function visibleBody(body: string): string {
  const sliced = bodyFromReadPoint(body);
  try {
    const hidden = concealClozes(sliced);
    if (hidden === sliced) return sliced;
    out("（挖空已遮住。wh flip 揭开答案。）");
    return hidden;
  } catch (error) {
    if (error instanceof MarkerError) {
      process.stderr.write(`警告：${error.message}\n`);
      return sliced;
    }
    throw error;
  }
}

/** 从阅读点那一行之后开始打。没有阅读点就从头打（ADR 0042）。 */
function bodyFromReadPoint(body: string): string {
  const mark = findReadPoint(body);
  return mark === null ? body : body.slice(mark.end);
}

/** 今天的队列与新鲜切片，供 next 与 queue 共用。子集和日末再练在配额之后再收一收。 */
export async function queueFor(
  root: string,
  library: LoadedLibrary
): Promise<{
  entries: readonly QueueEntry[];
  fresh: Set<NoteId>;
  deferred: { article: number; slice: number; card: number };
}> {
  const day = today();
  const readToday = await readTodayIds(root, day);
  const fresh = new Set<NoteId>();
  for (const [id, bornDay] of library.projection.born) {
    if (bornDay === day) fresh.add(id);
  }
  const shownToday = new Set<NoteId>();
  for (const event of library.events) {
    if (event.kind === "show" && event.day === day) shownToday.add(event.id);
  }
  const built = buildQueue({
    notes: library.notes,
    states: library.projection.states,
    today: day,
    quota: DEFAULT_QUOTA,
    readToday,
    fresh,
    skip: new Set(library.projection.cards.keys()),
    cards: library.projection.cards,
    shownToday,
    strandQuota: library.projection.strands,
  });
  let entries: QueueEntry[] = [...built.entries];
  const session = await readSubset(root);
  if (session?.mode === "outstanding") {
    entries = entries.filter((entry) => {
      const note = library.notes.find((candidate) => candidate.path === entry.path);
      return note ? matchesSubset(session, note) : false;
    });
  } else if (session?.mode === "all") {
    const matched = library.notes.filter((note) => matchesSubset(session, note));
    const all: QueueEntry[] = [];
    for (const note of matched) {
      const state =
        note.id === null ? undefined : library.projection.states.get(note.id);
      const card =
        note.id === null ? undefined : library.projection.cards.get(note.id);
      if (state?.retired || card?.retired) continue;
      if (note.id !== null && readToday.has(note.id)) continue;
      all.push({
        id: note.id,
        path: note.path,
        category: card ? "card" : state ? kindOf(state) : "article",
        priority: card?.priority ?? state?.priority ?? DEFAULT_PRIORITY,
        due: card?.due ?? state?.due ?? null,
      });
    }
    all.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      const da = a.due ?? day;
      const db = b.due ?? day;
      if (da !== db) return da < db ? -1 : 1;
      return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    });
    entries = all;
  }
  return { entries, deferred: built.deferred, fresh };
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
  if (head.category === "card") {
    const card = note.id ? library.projection.cards.get(note.id) : undefined;
    if (!card) throw new CliError(`队列里的卡片不见了：${head.path}`);
    await presentCard(root, library, note, card, "next");
    return 0;
  }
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

/** `wh done`：了结刚读那篇。这篇里还没收的挖空先收成卡片。 */
export async function commandDone(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = currentNote(library);
  const id = note.id;
  if (id === null) throw new CliError(`这篇还没有 id：${note.path}`);
  const collected = await writeClozeCards(
    root,
    library,
    { id, body: note.body, path: note.path },
    stamp(library),
    allIds(library)
  );
  return commandRetire(cwd, note.path, { root, at: collected.nextAt });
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
  const taken = allIds(library);
  const collected = await writeClozeCards(
    root,
    library,
    { id, body: note.body, path: note.path },
    stamp(library),
    taken
  );
  await appendEvent(root, {
    kind: "postpone",
    at: collected.nextAt,
    id,
    days: rounded,
  });
  const state = library.projection.states.get(id) ?? initialState(id);
  const base = state.due ?? today();
  const due = addDays(base, rounded);
  await syncNote(root, note.path, due, state.priority, {
    priorityAlways: library.events.some(
      (event) => event.kind === "priority" && event.id === id
    ),
  });
  if (isJson()) {
    emitJson({ id, path: note.path, days: rounded, due });
    return 0;
  }
  if (collected.created.length > 0) {
    out(`收成 ${collected.created.length} 张卡片。下次 wh next 会先遮住答案。`);
  }
  out(`已推后 ${rounded} 天：${note.path}　下次 ${due}`);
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
      const due = library.projection.states.get(id)?.due ?? null;
      await syncNote(root, note.path, due, rounded, { priorityAlways: true });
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
  const due = library.projection.states.get(id)?.due ?? null;
  await syncNote(root, note.path, due, rounded, { priorityAlways: true });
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
  flags: { root?: string; at?: number } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  const id = await ensureId(root, library, note);
  await appendEvent(root, {
    kind: "retire",
    at: flags.at ?? stamp(library),
    id,
  });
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
  /** 由 wh mark 收走结果，自己不再打印。 */
  readonly sink?: { created: string[]; cards: string[] };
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
    if (flags.sink) return 0;
    if (isJson()) {
      // 与下方同一套键。缺 dryRun 时，同一命令会有两套 --json。
      emitJson({
        parent: parentId,
        created: [],
        cards: [],
        skipped: highlights.length,
        dryRun: false,
      });
    } else out(`这篇的 ${highlights.length} 处高亮都切过了。`);
    return 0;
  }

  const stem = basename(note.path, extname(note.path));
  const relativeFolder = join(dirname(note.path), stem);
  const created: string[] = [];
  const cards: string[] = [];
  const taken = allIds(library);
  let at = stamp(library);

  for (const mark of chosen) {
    const id = newId(taken);
    taken.add(id);
    const relative = join(relativeFolder, `切片-${id}.md`).replace(/\\/g, "/");
    const quoted = normalizeQuoted(mark.text);
    const text = `---\n${idLine(id)}\n---\n\n${quoted}\n\n${citation(note.body, stem)}`;
    created.push(relative);
    if (flags.dryRun) {
      const planned = await writeClozeCards(
        root,
        library,
        { id, body: quoted, path: relative },
        at,
        taken,
        { dryRun: true, citeBody: note.body, citeStem: stem }
      );
      cards.push(...planned.created);
      continue;
    }
    if (parentId === null) throw new CliError(`这篇还没有 id：${note.path}`);
    await mkdir(join(root, relativeFolder), { recursive: true });
    await writeFile(join(root, relative), text, "utf8");
    const parentPriority =
      library.projection.states.get(parentId)?.priority ?? DEFAULT_PRIORITY;
    if (parentPriority !== DEFAULT_PRIORITY) {
      await syncNote(root, relative, null, parentPriority, {
        priorityAlways: true,
      });
    }
    await appendEvent(root, {
      kind: "extract",
      at,
      parent: parentId,
      child: id,
    });
    at += 1;
    const written = await writeClozeCards(
      root,
      library,
      { id, body: quoted, path: relative },
      at,
      taken,
      { citeBody: note.body, citeStem: stem }
    );
    at = written.nextAt;
    cards.push(...written.created);
  }

  if (flags.sink) {
    flags.sink.created.push(...created);
    flags.sink.cards.push(...cards);
    return 0;
  }
  if (isJson()) {
    emitJson({
      parent: parentId,
      created,
      cards,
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
  if (cards.length > 0) {
    out(
      flags.dryRun
        ? `其中 ${cards.length} 张卡片（未写入）：`
        : `同时收成 ${cards.length} 张卡片：`
    );
    for (const path of cards) out(`  ${path}`);
  }
  const skipped = highlights.length - chosen.length;
  if (skipped > 0) out(`跳过 ${skipped} 处已切过的。`);
  return 0;
}

const GRADES = ["again", "hard", "good", "easy"] as const;

function isGrade(value: string): value is Grade {
  return (GRADES as readonly string[]).includes(value);
}

/** 新事件的时间不早于流水里已有的任何一条。 */
export function stamp(library: LoadedLibrary): number {
  let at = Date.now();
  for (const event of library.events) {
    if (event.at >= at) at = event.at + 1;
  }
  return at;
}

function noteById(library: LoadedLibrary, id: NoteId): Note {
  const note = library.notes.find((candidate) => candidate.id === id);
  if (!note) throw new CliError(`笔记不在库里了：${id}`);
  return note;
}

/**
 * 刚呈现的那一篇：今天的阅读，或任意一次复习出示，取时间更晚的。
 * 翻牌揭开的是这一篇。
 */
function presented(library: LoadedLibrary): { id: NoteId; at: number } | null {
  const day = today();
  let best: { id: NoteId; at: number } | null = null;
  for (const event of library.events) {
    const hit =
      event.kind === "show" || (event.kind === "read" && event.day === day);
    if (!hit) continue;
    if (best === null || event.at >= best.at)
      best = { id: event.id, at: event.at };
  }
  return best;
}

function lastShow(library: LoadedLibrary): { id: NoteId; at: number } | null {
  let found: { id: NoteId; at: number } | null = null;
  for (const event of library.events) {
    if (event.kind !== "show") continue;
    found = { id: event.id, at: event.at };
  }
  return found;
}

function lastFlip(library: LoadedLibrary): { id: NoteId; at: number } | null {
  let found: { id: NoteId; at: number } | null = null;
  for (const event of library.events) {
    if (event.kind !== "flip") continue;
    found = { id: event.id, at: event.at };
  }
  return found;
}

interface ClozeSource {
  readonly id: NoteId;
  readonly body: string;
  readonly path: string;
}

/** 这篇自己的挖空，以及直接子条目上已经收成卡片的编号。 */
function coveredClozes(library: LoadedLibrary, parentId: NoteId): Set<string> {
  const parents = new Set<NoteId>([parentId]);
  for (const child of childrenOf(library.projection.states, parentId)) {
    parents.add(child.id);
  }
  const have = new Set<string>();
  for (const card of library.projection.cards.values()) {
    if (parents.has(card.parent)) have.add(card.cloze);
  }
  return have;
}

/**
 * 把一篇正文里还没收过的挖空写成卡片。
 * 身份是这里追加的 card 事件。dryRun 只计划路径。
 */
async function writeClozeCards(
  root: string,
  library: LoadedLibrary,
  source: ClozeSource,
  at: number,
  taken: Set<NoteId>,
  options: { dryRun?: boolean; citeBody?: string; citeStem?: string } = {}
): Promise<{ created: string[]; skipped: number; nextAt: number }> {
  if (library.projection.cards.has(source.id)) {
    return { created: [], skipped: 0, nextAt: at };
  }
  let numbers: string[];
  try {
    numbers = clozeNumbers(source.body);
  } catch (error) {
    if (error instanceof MarkerError) throw new CliError(error.message);
    throw error;
  }
  const have = coveredClozes(library, source.id);
  const pending = numbers.filter((marker) => !have.has(marker));
  const skipped = numbers.length - pending.length;
  if (pending.length === 0) return { created: [], skipped, nextAt: at };

  const stem = basename(source.path, extname(source.path));
  const relativeFolder = join(dirname(source.path), stem);
  const created: string[] = [];
  if (!options.dryRun) {
    await mkdir(join(root, relativeFolder), { recursive: true });
  }
  let cursor = at;
  for (const marker of pending) {
    const id = newId(taken);
    taken.add(id);
    let passage: string;
    try {
      passage = passageForCloze(source.body, marker);
    } catch (error) {
      if (error instanceof MarkerError) throw new CliError(error.message);
      throw error;
    }
    const relative = join(relativeFolder, `卡片-${marker}-${id}.md`).replace(
      /\\/g,
      "/"
    );
    created.push(relative);
    if (options.dryRun) continue;
    const text = `---\n${idLine(id)}\nwh-kind: card\n---\n\n${passage}\n\n${citation(options.citeBody ?? source.body, options.citeStem ?? stem)}`;
    await writeFile(join(root, relative), text, "utf8");
    await appendEvent(root, {
      kind: "card",
      at: cursor,
      parent: source.id,
      child: id,
      cloze: marker,
    });
    cursor += 1;
  }
  return { created, skipped, nextAt: options.dryRun ? at : cursor };
}

/**
 * 把当前这篇里人已经写好的挖空收成卡片。
 * 每个编号一张，同一编号的多个空合成一张。不扫描别的笔记。
 * 这是从「写好挖空」到「按记忆间隔再出现」的那一个动作。
 */
export async function commandCard(
  cwd: string,
  target?: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note =
    target === undefined ? currentNote(library) : findNote(library, target);
  const parentId = await ensureId(root, library, note);
  if (library.projection.cards.has(parentId)) {
    throw new CliError("这篇已经是卡片。要再挖空，先切一片再收。");
  }

  let numbers: string[];
  try {
    numbers = clozeNumbers(note.body);
  } catch (error) {
    if (error instanceof MarkerError) throw new CliError(error.message);
    throw error;
  }
  if (numbers.length === 0) {
    throw new CliError(
      "这篇正文里没有挖空。先写 {{c1::答案}}，再运行 wh card。"
    );
  }

  const written = await writeClozeCards(
    root,
    library,
    { id: parentId, body: note.body, path: note.path },
    stamp(library),
    allIds(library)
  );
  const payload: CardCut = {
    parent: parentId,
    created: written.created,
    skipped: written.skipped,
  };
  if (isJson()) {
    emitJson(payload);
    return 0;
  }
  if (written.created.length === 0) {
    out("这些挖空都已经是卡片了。");
    return 0;
  }
  out(`收成 ${written.created.length} 张卡片：`);
  for (const path of written.created) out(`  ${path}`);
  if (written.skipped > 0) out(`跳过 ${written.skipped} 个已经有的挖空。`);
  out("下次 wh next 会先遮住答案。先 wh flip，再 wh grade。");
  return 0;
}

function shownToday(library: LoadedLibrary, day: string): Set<NoteId> {
  const ids = new Set<NoteId>();
  for (const event of library.events) {
    if (event.kind === "show" && event.day === day) ids.add(event.id);
  }
  return ids;
}

/** 出示一张卡片的题面。next 与 review 共用，都不改到期日。 */
async function presentCard(
  root: string,
  library: LoadedLibrary,
  note: Note,
  card: CardState,
  shape: "next" | "review"
): Promise<void> {
  let prompt: string;
  try {
    prompt = concealClozes(note.body);
  } catch (error) {
    if (error instanceof MarkerError) throw new CliError(error.message);
    throw error;
  }
  const day = today();
  await appendEvent(root, {
    kind: "show",
    at: stamp(library),
    id: card.id,
    day,
  });
  if (shape === "next") {
    if (isJson()) {
      emitJson({
        id: card.id,
        path: note.path,
        day,
        reps: card.reps,
        due: card.due,
        intervalDays: card.intervalDays,
      });
      return;
    }
  } else if (isJson()) {
    const face: ReviewFace = {
      id: card.id,
      path: note.path,
      cloze: card.cloze,
      due: card.due,
      reps: card.reps,
      intervalDays: card.intervalDays,
      prompt,
      revealed: false,
      leech: card.leech,
    };
    emitJson(face);
    return;
  }
  const when =
    card.reps === 0 ? "新卡" : `第 ${card.reps} 次，到期 ${card.due ?? day}`;
  out(`# 复习 ${note.path}　${card.cloze}　${when}`);
  out("（答案已遮住。先 wh flip，再 wh grade again、hard、good 或 easy。）");
  if (card.leech) out("这张是顽固卡。评完之后把它拆小，不要原样再背。");
  const shown = renderBody(prompt, {
    width: terminalWidth(),
    color: useColor(process.stdout),
  });
  if (shown !== "") raw(`${shown}\n`);
}

/** 出示一张到期卡片的题面。不改到期日。答案不出现在输出里。 */
export async function commandReview(
  cwd: string,
  target?: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const day = today();
  const seen = shownToday(library, day);
  let card: CardState | undefined;
  let note: Note | undefined;
  if (target !== undefined) {
    note = findNote(library, target);
    card = note.id ? library.projection.cards.get(note.id) : undefined;
    if (!card) throw new CliError("这不是卡片。");
    if (card.retired) throw new CliError("这张卡片已经了结。");
    if (card.due !== null && card.due > day) {
      throw new CliError("这张卡片还没到期。");
    }
    if (seen.has(card.id)) {
      throw new CliError("这张今天已经出示过。先 wh flip 再评分。");
    }
  } else {
    const due = dueCards(library.projection.cards, library.notes, day).filter(
      (item) => !seen.has(item.card.id)
    );
    const head = due[0];
    if (!head) throw new CliError("今天没有该复习的卡片。");
    card = head.card;
    note = noteById(library, card.id);
  }
  await presentCard(root, library, note, card, "review");
  return 0;
}

/** 揭开刚呈现的那一篇的答案。先出示或先读过，才能揭。 */
export async function commandFlip(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const current = presented(library);
  if (current === null) {
    throw new CliError(
      "没有可揭开的内容。先 wh next 阅读，或 wh review 复习。"
    );
  }
  const note = noteById(library, current.id);
  const card = library.projection.cards.get(current.id);
  let answer: string;
  if (card && occlusionCloze(note.body) !== null) {
    answer = await revealOcclusion(root, note, card.cloze);
  } else {
    try {
      // 卡片只揭开这一号，别的空继续遮住。主题翻牌则全部揭开。
      answer = card
        ? revealCloze(note.body, card.cloze)
        : revealClozes(note.body);
    } catch (error) {
      if (error instanceof MarkerError) throw new CliError(error.message);
      throw error;
    }
  }
  await appendEvent(root, {
    kind: "flip",
    at: stamp(library),
    id: current.id,
    day: today(),
  });
  const face: FlipFace = {
    id: current.id,
    path: note.path,
    cloze: card?.cloze ?? null,
    answer,
    revealed: true,
  };
  if (isJson()) {
    emitJson(face);
    return 0;
  }
  out(`# 答案 ${note.path}`);
  const shown = renderBody(answer, {
    width: terminalWidth(),
    color: useColor(process.stdout),
  });
  if (shown !== "") raw(`${shown}\n`);
  return 0;
}

/** 给刚揭开的那张卡片打分。没翻牌就拒绝。 */
export async function commandGrade(
  cwd: string,
  rating: string,
  flags: { root?: string } = {}
): Promise<number> {
  if (!isGrade(rating)) {
    throw new CliError("评分只能是 again、hard、good、easy。");
  }
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const show = lastShow(library);
  if (show === null) {
    throw new CliError("先运行 wh next 或 wh review，看过题面再评分。");
  }
  const flip = lastFlip(library);
  if (flip === null || flip.id !== show.id || flip.at < show.at) {
    throw new CliError("先 wh flip 揭开答案，再评分。");
  }
  const card = library.projection.cards.get(show.id);
  if (!card) throw new CliError("刚揭开的不是卡片。");
  const note = noteById(library, show.id);
  const day = today();
  const elapsed =
    card.last === null ? 0 : Math.max(0, daysBetween(card.last, day));
  const prev =
    card.stability === null ||
    card.stabilityFast === null ||
    card.difficulty === null
      ? null
      : {
          stability: card.stability,
          stabilityFast: card.stabilityFast,
          difficulty: card.difficulty,
        };
  const memory = nextMemory(prev, elapsed, rating);
  const intervalDays = nextIntervalDays(memory);
  const due = addDays(day, intervalDays);
  const lapses = rating === "again" ? card.lapses + 1 : 0;
  const leech = lapses >= LEECH_LAPSES;
  await appendEvent(root, {
    kind: "grade",
    at: stamp(library),
    id: show.id,
    grade: rating,
    elapsed,
  });
  await syncNote(root, note.path, due, card.priority, {
    priorityAlways: library.events.some(
      (event) => event.kind === "priority" && event.id === show.id
    ),
  });
  const result: GradeResult = {
    id: show.id,
    path: note.path,
    grade: rating,
    due,
    intervalDays,
    reps: card.reps + 1,
    elapsed,
    leech,
  };
  if (isJson()) {
    emitJson(result);
    return 0;
  }
  out(`已评分 ${rating}：${note.path}　下次 ${due}（${intervalDays} 天后）`);
  if (leech) out("这张已经连续三次遗忘，是顽固卡。把它拆小，不要原样再背。");
  return 0;
}

const TIERS: Readonly<Record<string, TriageTier>> = {
  now: "now",
  现在: "now",
  现在读: "now",
  today: "today",
  今天: "today",
  今天读: "today",
  week: "week",
  本周: "week",
  本周读: "week",
  later: "later",
  稍后: "later",
  drop: "drop",
  丢弃: "drop",
};

function parseTier(raw: string): TriageTier {
  const tier = TIERS[raw];
  if (tier === undefined) {
    throw new CliError(
      "分诊只能是 now、today、week、later、drop（或 现在读、今天读、本周读、稍后、丢弃）。"
    );
  }
  return tier;
}

/** 分诊只改可读性：写一条 triage，不改正文（ADR 0013）。 */
export async function commandTriage(
  cwd: string,
  tierRaw: string,
  target: string,
  flags: { root?: string } = {}
): Promise<number> {
  const tier = parseTier(tierRaw);
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const note = findNote(library, target);
  const id = await ensureId(root, library, note);
  const state = library.projection.states.get(id) ?? initialState(id);
  if (state.retired && tier !== "drop") {
    throw new CliError("这篇已经了结。分诊不会把它重新排队。");
  }
  const absolute = join(root, note.path);
  const before = await readFile(absolute, "utf8");
  const bodyBefore = splitNote(before).body;
  let from: string | null = null;
  if (tier === "now" || tier === "today") from = today();
  if (tier === "week") {
    let weeks = 0;
    for (const event of library.events) {
      if (event.kind === "triage" && event.tier === "week") weeks += 1;
    }
    from = addDays(today(), weeks % 7);
  }
  await appendEvent(root, {
    kind: "triage",
    at: stamp(library),
    id,
    tier,
    from,
  });
  const after = await readFile(absolute, "utf8");
  if (splitNote(after).body !== bodyBefore) {
    throw new CliError("分诊改到了正文。这一步只该认领或保持原样。");
  }
  const held = tier === "later";
  const retired = tier === "drop" || state.retired;
  if (isJson()) {
    emitJson({ id, path: note.path, tier, from, held, retired });
    return 0;
  }
  const when = from === null ? "不排队" : `从 ${from} 起可读`;
  out(`已分诊 ${tier}：${note.path}　${when}`);
  return 0;
}

export interface StrandFlags {
  readonly root?: string;
  readonly quota?: number;
  readonly off?: string;
}

/** 声明线的配额，或把一篇文章 / 切片放进至多一条线（ADR 0009）。 */
export async function commandStrand(
  cwd: string,
  name: string | undefined,
  target: string | undefined,
  flags: StrandFlags = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  if (flags.off !== undefined) {
    const note = findNote(library, flags.off);
    const id = await ensureId(root, library, note);
    if (library.projection.cards.has(id)) {
      throw new CliError("卡片不进线。线只收文章和切片。");
    }
    await appendEvent(root, {
      kind: "assign",
      at: stamp(library),
      id,
      strand: "",
    });
    if (isJson()) emitJson({ name: null, quota: null, id, path: note.path });
    else out(`已移出线：${note.path}`);
    return 0;
  }
  const strandName = (name ?? "").trim();
  if (strandName === "") throw new CliError("线要有名字。");
  let at = stamp(library);
  let quota = flags.quota ?? library.projection.strands.get(strandName) ?? 1;
  if (!Number.isFinite(quota) || quota < 1) {
    throw new CliError("线的配额至少是 1。");
  }
  quota = Math.round(quota);
  if (flags.quota !== undefined || target === undefined) {
    await appendEvent(root, {
      kind: "strand",
      at,
      name: strandName,
      quota,
    });
    at += 1;
  }
  let id: NoteId | null = null;
  let path: string | null = null;
  if (target !== undefined) {
    const note = findNote(library, target);
    id = await ensureId(root, library, note);
    if (library.projection.cards.has(id)) {
      throw new CliError("卡片不进线。线只收文章和切片。");
    }
    path = note.path;
    await appendEvent(root, {
      kind: "assign",
      at,
      id,
      strand: strandName,
    });
  }
  if (isJson()) emitJson({ name: strandName, quota, id, path });
  else if (path === null) out(`线 ${strandName}　每天 ${quota} 条`);
  else out(`已放入线 ${strandName}：${path}　每天 ${quota} 条`);
  return 0;
}

async function resolveImage(root: string, target: string): Promise<string> {
  const wanted = target.replace(/\\/g, "/").replace(/^\.\//, "");
  try {
    const info = await stat(join(root, wanted));
    if (info.isFile()) return wanted;
  } catch {
    // 下面统一报找不到。
  }
  throw new CliError(`库里找不到这张图片：${target}`);
}

/** 在图片旁边的 json 里记下或改掉一块框（ADR 0024）。 */
export async function commandBox(
  cwd: string,
  imageArg: string,
  cloze: string,
  raw: readonly string[],
  flags: { root?: string } = {}
): Promise<number> {
  if (raw.length !== 4)
    throw new CliError("框要四个数：x y w h，都是 0 到 100 的百分比。");
  const [x, y, w, h] = raw.map(Number);
  const box: Box = {
    cloze,
    x: x ?? Number.NaN,
    y: y ?? Number.NaN,
    w: w ?? Number.NaN,
    h: h ?? Number.NaN,
  };
  const problem = boxError(box);
  if (problem) throw new CliError(problem);
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const image = await resolveImage(root, imageArg);
  const path = sidecarPath(image);
  let boxes: Box[] = [];
  try {
    boxes = parseBoxes(await readFile(join(root, path), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new CliError((error as Error).message);
    }
  }
  const next = renderBoxes(upsertBox(boxes, box));
  await writeFile(join(root, path), next, "utf8");
  if (isJson()) emitJson({ image, cloze, path });
  else out(`已记下框 ${cloze}：${path}`);
  return 0;
}

function notesEmbedding(library: LoadedLibrary, imagePath: string): Note[] {
  const name = basename(imagePath);
  return library.notes.filter((note) => {
    const embedded = embeddedImage(note.body);
    if (!embedded) return false;
    const normalized = embedded.replace(/\\/g, "/");
    return (
      normalized === imagePath ||
      normalized === name ||
      basename(normalized) === name
    );
  });
}

async function writePreview(
  root: string,
  imagePath: string,
  boxes: readonly Box[],
  reveal: string | null,
  fileName: string
): Promise<string> {
  const dir = join(root, ".WenHuo", "preview");
  await mkdir(dir, { recursive: true });
  const src = relative(dir, join(root, imagePath)).split(sep).join("/");
  const html = occlusionHtml(src, boxes, reveal);
  const relativePath = `.WenHuo/preview/${fileName}`;
  await writeFile(join(root, relativePath), html, "utf8");
  return relativePath;
}

async function revealOcclusion(
  root: string,
  note: Note,
  cloze: string
): Promise<string> {
  const embedded = embeddedImage(note.body);
  if (!embedded) throw new CliError("这张遮挡卡没有图片。");
  const imagePath = await findImage(root, note.path, embedded);
  let boxes: Box[];
  try {
    boxes = parseBoxes(
      await readFile(join(root, sidecarPath(imagePath)), "utf8")
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new CliError("找不到这张图旁边的遮挡 json。先 wh box。");
    }
    throw new CliError((error as Error).message);
  }
  const box = boxes.find((item) => item.cloze === cloze);
  if (!box) throw new CliError(`json 里没有 ${cloze} 这块框。`);
  const preview = await writePreview(
    root,
    imagePath,
    boxes,
    cloze,
    `${note.id ?? cloze}.html`
  );
  return `${note.body.trim()}\n\n揭开 ${cloze}：左 ${box.x}%、上 ${box.y}%、宽 ${box.w}%、高 ${box.h}%。\n预览：${preview}\n`;
}

async function findImage(
  root: string,
  notePath: string,
  embedded: string
): Promise<string> {
  const name = basename(embedded.replace(/\\/g, "/"));
  const folder = dirname(notePath).replace(/\\/g, "/");
  const parent = folder.includes("/")
    ? folder.slice(0, folder.lastIndexOf("/"))
    : ".";
  const guesses = [
    embedded.replace(/\\/g, "/"),
    name,
    folder === "." ? name : `${folder}/${name}`,
    parent === "." ? name : `${parent}/${name}`,
  ];
  for (const guess of guesses) {
    try {
      const info = await stat(join(root, guess));
      if (info.isFile()) return guess;
    } catch {
      // 换下一个猜法。
    }
  }
  throw new CliError(`库里找不到遮挡卡上的图片：${name}`);
}

/**
 * 按 json 里的框收成遮挡卡。每块一个编号，走和挖空同一套卡片与 FSRS。
 */
export async function commandOcclude(
  cwd: string,
  imageArg: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const library = await loadLibrary(root);
  const image = await resolveImage(root, imageArg);
  let boxes: Box[];
  try {
    boxes = parseBoxes(await readFile(join(root, sidecarPath(image)), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new CliError("这张图还没有框。先 wh box。");
    }
    throw new CliError((error as Error).message);
  }
  if (boxes.length === 0) throw new CliError("json 里还没有框。");
  const hosts = notesEmbedding(library, image);
  if (hosts.length > 1) {
    throw new CliError(
      `有 ${hosts.length} 篇嵌入了这张图，请只留一篇：${hosts.map((n) => n.path).join("、")}`
    );
  }
  const taken = allIds(library);
  let parentPath: string;
  let parentId: NoteId;
  if (hosts.length === 1) {
    const host = hosts[0] as Note;
    parentPath = host.path;
    parentId = await ensureId(root, library, host);
  } else {
    const stem = imageStem(image);
    parentPath = join(dirname(image), `${stem}.md`).replace(/\\/g, "/");
    const existing = library.notes.find((note) => note.path === parentPath);
    if (existing) {
      parentId = await ensureId(root, library, existing);
    } else {
      parentId = newId(taken);
      taken.add(parentId);
      const text = `---\n${idLine(parentId)}\n---\n\n![[${basename(image)}]]\n`;
      await mkdir(join(root, dirname(parentPath)), { recursive: true });
      await writeFile(join(root, parentPath), text, "utf8");
    }
  }
  const have = new Set<string>();
  for (const card of library.projection.cards.values()) {
    if (card.parent === parentId) have.add(card.cloze);
  }
  const numbers = [...new Set(boxes.map((box) => box.cloze))];
  const pending = numbers.filter((marker) => !have.has(marker));
  const skipped = numbers.length - pending.length;
  const stem = imageStem(image);
  const folder = join(dirname(image), stem).replace(/\\/g, "/");
  const created: string[] = [];
  if (pending.length > 0) await mkdir(join(root, folder), { recursive: true });
  let at = stamp(library);
  for (const marker of pending) {
    const id = newId(taken);
    taken.add(id);
    const path = `${folder}/卡片-${marker}-${id}.md`;
    const hostBody = hosts.length === 1 ? (hosts[0] as Note).body : "";
    const text = `---\n${idLine(id)}\nwh-kind: card\n---\n\n![[${basename(image)}]]\n\n遮挡 ${marker}\n\n${citation(hostBody, stem)}`;
    await writeFile(join(root, path), text, "utf8");
    await appendEvent(root, {
      kind: "card",
      at,
      parent: parentId,
      child: id,
      cloze: marker,
    });
    at += 1;
    created.push(path);
  }
  const preview = await writePreview(root, image, boxes, null, `${stem}.html`);
  if (isJson()) {
    emitJson({ image, parent: parentId, created, skipped, preview });
    return 0;
  }
  out(`收成 ${created.length} 张遮挡卡。预览：${preview}`);
  for (const path of created) out(`  ${path}`);
  if (skipped > 0) out(`跳过 ${skipped} 块已经是卡片的。`);
  return 0;
}

/** 找出有图没 json、有遮挡 json 没图。不改文件。 */
export async function commandScan(
  cwd: string,
  flags: { root?: string } = {}
): Promise<number> {
  const root = flags.root ? flags.root : await requireRoot(cwd);
  const images: string[] = [];
  const jsonFiles: { path: string; text: string }[] = [];
  const imageExt = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      const path = relative(root, full).split(sep).join("/");
      const ext = extname(entry.name).toLowerCase();
      if (imageExt.has(ext)) images.push(path);
      else if (ext === ".json") {
        jsonFiles.push({ path, text: await readFile(full, "utf8") });
      }
    }
  }

  await walk(root);
  const report = classifyMedia(images, jsonFiles);
  if (isJson()) {
    emitJson({
      missingJson: report.missingJson,
      missingImage: report.missingImage,
      invalid: report.invalid,
    });
  } else {
    out(`有图没 json：${report.missingJson.length}`);
    for (const path of report.missingJson) out(`  ${path}`);
    out(`有 json 没图：${report.missingImage.length}`);
    for (const path of report.missingImage) out(`  ${path}`);
    out(`json 读不出来：${report.invalid.length}`);
    for (const path of report.invalid) out(`  ${path}`);
  }
  return report.missingImage.length > 0 || report.invalid.length > 0 ? 1 : 0;
}

/** 今天已经读过哪些 id。 */
async function readTodayIds(root: string, day: string): Promise<Set<NoteId>> {
  const ids = new Set<NoteId>();
  for (const event of (await loadJournal(root)).events) {
    if (event.kind === "read" && event.day === day) ids.add(event.id);
  }
  return ids;
}
