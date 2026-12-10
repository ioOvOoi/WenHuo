/**
 * 两个只增不改的流水（ADR 0028 / 0030）。
 *
 * readlog.ndjson  阅读轮次、切片、阅读点、优先级、了结
 * revlog.ndjson   卡片评分。记忆状态只从这里重放（ADR 0002、0043）。
 *
 * 除了 `wh: <id>` 那一行，条目的一切状态都由这些事件重放得出。
 */

import type { Grade, NoteId } from "./types.ts";

/** 分诊五档。前三档带可读起始日，稍后先按住，丢弃是了结（ADR 0013）。 */
export type TriageTier = "now" | "today" | "week" | "later" | "drop";

export const REVLOG = "revlog.ndjson";
export const READLOG = "readlog.ndjson";

/**
 * 读完一轮。同一 id 同一天可以有多条，每条都是一次 FSRS 更新。
 * 阅读没有用户评分：缺省的 `grade` 在重放时按 good（ADR 0044）。
 */
export interface ReadEvent {
  readonly kind: "read";
  readonly at: number;
  readonly id: NoteId;
  /** 本地日期 YYYY-MM-DD。 */
  readonly day: string;
  /** 这一轮之前的间隔天数；第一次读为 null。不再拿来乘固定倍数。 */
  readonly intervalBefore: number | null;
  /** 距上次阅读的天数。第一次为 0。旧流水没有这个字段时，重放按日期推。 */
  readonly elapsed?: number;
  /** 喂给 FSRS 的评分。新写入的阅读轮次固定是 good。 */
  readonly grade?: Grade;
}

/** 切出一片新的切片。child 的父是 parent。 */
export interface ExtractEvent {
  readonly kind: "extract";
  readonly at: number;
  readonly parent: NoteId;
  readonly child: NoteId;
}

/** 记下读到哪一句。 */
export interface PointEvent {
  readonly kind: "point";
  readonly at: number;
  readonly id: NoteId;
  readonly anchor: string;
}

/** 改优先级。0 到 100，越小越先。 */
export interface PriorityEvent {
  readonly kind: "priority";
  readonly at: number;
  readonly id: NoteId;
  readonly value: number;
}

/** 推迟到以后。不记欠账，只改到期日（ADR 0033）。 */
export interface PostponeEvent {
  readonly kind: "postpone";
  readonly at: number;
  readonly id: NoteId;
  /** 推后多少天，至少 1。 */
  readonly days: number;
}

/** 了结。笔记还在，不再进队列。 */
export interface RetireEvent {
  readonly kind: "retire";
  readonly at: number;
  readonly id: NoteId;
}

/** 卡片评分。写进 revlog，是记忆状态的正本。 */
export interface GradeEvent {
  readonly kind: "grade";
  readonly at: number;
  readonly id: NoteId;
  readonly grade: Grade;
  /** 距上次复习过了多少天。新卡为 0。 */
  readonly elapsed: number;
}

/**
 * 把一篇里的一个挖空编号收成一张卡片。
 * 身份只来自这条事件，不来自正文里有没有 `{{cN::}}`（ADR 0043）。
 */
export interface CardEvent {
  readonly kind: "card";
  readonly at: number;
  readonly parent: NoteId;
  readonly child: NoteId;
  /** 挖空编号，如 c1。 */
  readonly cloze: string;
}

/** 题面已经给用户看过。不改到期日，只用来知道「刚在复习哪一张」。 */
export interface ShowEvent {
  readonly kind: "show";
  readonly at: number;
  readonly id: NoteId;
  readonly day: string;
}

/** 答案已经揭开。评分之前必须有一条，而且晚于对应的 show（先揭后评）。 */
export interface FlipEvent {
  readonly kind: "flip";
  readonly at: number;
  readonly id: NoteId;
  readonly day: string;
}

/** 声明一条线的每日配额。再指派只换归属，不删这条历史（ADR 0009）。 */
export interface StrandEvent {
  readonly kind: "strand";
  readonly at: number;
  readonly name: string;
  readonly quota: number;
}

/** 把一篇文章或切片放进一条线。strand 为空表示移出，历史仍在。 */
export interface AssignEvent {
  readonly kind: "assign";
  readonly at: number;
  readonly id: NoteId;
  readonly strand: string;
}

/**
 * 分诊。`from` 是当时算好的可读起始日，重放不再问「今天」。
 * 稍后与丢弃的 from 为 null。
 */
export interface TriageEvent {
  readonly kind: "triage";
  readonly at: number;
  readonly id: NoteId;
  readonly tier: TriageTier;
  readonly from: string | null;
}

/** 忘掉记忆状态，排到同优先级末尾重学。不是了结。 */
export interface ForgetEvent {
  readonly kind: "forget";
  readonly at: number;
  readonly id: NoteId;
}

/** 把已了结或稍后的笔记召回队列。记忆状态保留。 */
export interface RememberEvent {
  readonly kind: "remember";
  readonly at: number;
  readonly id: NoteId;
  readonly from: string;
}

export type Event =
  | ReadEvent
  | ExtractEvent
  | PointEvent
  | PriorityEvent
  | RetireEvent
  | PostponeEvent
  | GradeEvent
  | CardEvent
  | ShowEvent
  | FlipEvent
  | StrandEvent
  | AssignEvent
  | TriageEvent
  | ForgetEvent
  | RememberEvent;

export function fileFor(event: Event): typeof REVLOG | typeof READLOG {
  return event.kind === "grade" ? REVLOG : READLOG;
}

/** 按流水文件分组，便于一次写完。 */
export function groupByFile(events: readonly Event[]): Map<string, Event[]> {
  const out = new Map<string, Event[]>();
  for (const event of events) {
    const file = fileFor(event);
    const list = out.get(file);
    if (list) list.push(event);
    else out.set(file, [event]);
  }
  return out;
}

/**
 * 时间必须递增。只校验这一批内部，跨批由调用方保证。
 * 一条事件缺 at、或比前一条早，都抛错。
 */
export function assertOrdered(events: readonly Event[]): void {
  let previous = Number.NEGATIVE_INFINITY;
  for (const event of events) {
    const at = (event as { at?: unknown }).at;
    if (typeof at !== "number" || !Number.isFinite(at)) {
      throw new Error(`事件缺少时间：${event.kind}`);
    }
    if (at < previous) throw new Error(`事件时间倒退：${event.kind}`);
    previous = at;
  }
}
