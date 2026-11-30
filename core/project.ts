/**
 * 重放流水，得到每个条目此刻的状态（ADR 0028 / 0030）。
 *
 * 这是阶段 1 唯一的状态来源。笔记文件里只有一行 id，没有任何派生字段。
 */

import { addDays, dayKey } from "./day.ts";
import type { Event, ReadEvent } from "./journal.ts";
import {
  DEFAULT_A_FACTOR,
  initialState,
  type NoteId,
  type TopicState,
} from "./types.ts";

export interface Projection {
  /** id → 当前状态。只含有过事件的 id。 */
  readonly states: Map<NoteId, TopicState>;
  /** 切片是哪个日子切出来的。用于「次日才入队」。 */
  readonly born: Map<NoteId, string>;
}

function put(states: Map<NoteId, TopicState>, id: NoteId): TopicState {
  const existing = states.get(id);
  if (existing) return existing;
  const fresh = initialState(id);
  states.set(id, fresh);
  return fresh;
}

/** 一轮阅读之后的间隔：上次间隔乘 A-Factor，至少 1 天。 */
export function nextInterval(
  intervalBefore: number | null,
  aFactor: number
): number {
  const base =
    intervalBefore === null || intervalBefore < 1 ? 1 : intervalBefore;
  const raw = base * aFactor;
  if (!Number.isFinite(raw)) return 1;
  return Math.max(1, Math.round(raw));
}

/** 重放全部事件。顺序即数组顺序；调用方负责按时间排好。 */
export function projectTopics(
  events: readonly Event[],
  aFactor: number = DEFAULT_A_FACTOR
): Projection {
  const states = new Map<NoteId, TopicState>();
  const born = new Map<NoteId, string>();

  for (const event of events) {
    switch (event.kind) {
      case "read": {
        const state = put(states, event.id);
        const interval = nextInterval(event.intervalBefore, aFactor);
        states.set(event.id, {
          ...state,
          reps: state.reps + 1,
          last: event.day,
          due: addDays(event.day, interval),
          intervalDays: interval,
        });
        break;
      }
      case "extract": {
        const parent = put(states, event.parent);
        states.set(event.parent, parent);
        const child = put(states, event.child);
        states.set(event.child, {
          ...child,
          parent: event.parent,
          priority: parent.priority,
        });
        born.set(event.child, dayKey(event.at));
        break;
      }
      case "postpone": {
        const state = put(states, event.id);
        const base = state.due ?? dayKey(event.at);
        const days = Math.max(1, Math.round(event.days));
        states.set(event.id, {
          ...state,
          due: addDays(base, days),
          intervalDays: (state.intervalDays ?? 0) + days,
        });
        break;
      }
      case "priority": {
        const state = put(states, event.id);
        const value = Math.min(100, Math.max(0, Math.round(event.value)));
        states.set(event.id, { ...state, priority: value });
        break;
      }
      case "retire": {
        const state = put(states, event.id);
        states.set(event.id, { ...state, retired: true });
        break;
      }
      case "point": {
        const state = put(states, event.id);
        states.set(event.id, { ...state, read: event.anchor });
        break;
      }
      case "grade":
        // 阶段 1 没有卡片。评分事件保留在类型里，重放时忽略。
        break;
    }
  }

  return { states, born };
}

/** 某个 id 最近一轮阅读事件的日期，没有返回 null。 */
export function lastReadDay(
  events: readonly Event[],
  id: NoteId
): string | null {
  let day: string | null = null;
  for (const event of events) {
    if (event.kind !== "read") continue;
    if (event.id !== id) continue;
    day = (event as ReadEvent).day;
  }
  return day;
}
