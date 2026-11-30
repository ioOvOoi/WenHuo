/**
 * 两个只增不改的流水（ADR 0028 / 0030）。
 *
 * readlog.ndjson  阅读轮次、切片、阅读点、优先级、了结
 * revlog.ndjson   卡片评分。阶段 1 不写，为卡片预留。
 *
 * 除了 `wh: <id>` 那一行，条目的一切状态都由这些事件重放得出。
 */

import type { Grade, NoteId } from "./types.ts";

export const REVLOG = "revlog.ndjson";
export const READLOG = "readlog.ndjson";

/** 读完一轮。同一 id 同一天可以有多条，重放时取最后一条。 */
export interface ReadEvent {
  readonly kind: "read";
  readonly at: number;
  readonly id: NoteId;
  /** 本地日期 YYYY-MM-DD。 */
  readonly day: string;
  /** 这一轮之前的间隔天数；第一次读为 null。 */
  readonly intervalBefore: number | null;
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

/** 卡片评分。阶段 1 不产生。 */
export interface GradeEvent {
  readonly kind: "grade";
  readonly at: number;
  readonly id: NoteId;
  readonly grade: Grade;
  /** 距上次复习过了多少天。新卡为 0。 */
  readonly elapsed: number;
}

export type Event =
  | ReadEvent
  | ExtractEvent
  | PointEvent
  | PriorityEvent
  | RetireEvent
  | PostponeEvent
  | GradeEvent;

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
