/**
 * 队列由状态派生，不落盘（ADR 0006）。
 *
 * 两类加一条总量：文章与切片。撞到分项上限跳过这一类，撞到总量全部顺延。
 */

import {
  DEFAULT_PRIORITY,
  kindOf,
  type Note,
  type NoteId,
  type Quota,
  type TopicState,
} from "./types.ts";

export type QueueCategory = "article" | "slice";

export interface QueueEntry {
  /** 还没认领的笔记为 null。 */
  readonly id: NoteId | null;
  readonly path: string;
  readonly category: QueueCategory;
  readonly priority: number;
  /** null 表示立刻可读。 */
  readonly due: string | null;
}

export interface QueueInput {
  readonly notes: readonly Note[];
  readonly states: ReadonlyMap<NoteId, TopicState>;
  /** 本地日期 YYYY-MM-DD。 */
  readonly today: string;
  readonly quota: Quota;
  /** 今天已经读过一轮的 id，不再出现。 */
  readonly readToday?: ReadonlySet<NoteId>;
  /** 今天才切出来的切片，次日才入队（ADR 0034）。 */
  readonly fresh?: ReadonlySet<NoteId>;
  /** 卡片不进阅读队列。身份由调用方从流水给出，这里不看正文。 */
  readonly skip?: ReadonlySet<NoteId>;
}

export interface QueueResult {
  readonly entries: readonly QueueEntry[];
  /** 被上限挡在门外的条数。 */
  readonly deferred: Readonly<Record<QueueCategory, number>>;
}

/** 到期日没到、或者已经了结、或者今天已经读过，都不进今天的队列。 */
export function isEligible(
  id: NoteId | null,
  state: TopicState | undefined,
  today: string,
  readToday?: ReadonlySet<NoteId>,
  fresh?: ReadonlySet<NoteId>
): boolean {
  if (state?.retired) return false;
  if (id !== null && readToday?.has(id)) return false;
  if (id !== null && fresh?.has(id)) return false;
  if (state?.due === null || state === undefined) return true;
  return state.due <= today;
}

function compare(a: QueueEntry, b: QueueEntry, today: string): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  const da = a.due ?? today;
  const db = b.due ?? today;
  if (da !== db) return da < db ? -1 : 1;
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

export function buildQueue(input: QueueInput): QueueResult {
  const candidates: QueueEntry[] = [];
  for (const note of input.notes) {
    if (note.id !== null && input.skip?.has(note.id)) continue;
    const state = note.id === null ? undefined : input.states.get(note.id);
    if (!isEligible(note.id, state, input.today, input.readToday, input.fresh))
      continue;
    candidates.push({
      id: note.id,
      path: note.path,
      category: state ? kindOf(state) : "article",
      priority: state?.priority ?? DEFAULT_PRIORITY,
      due: state?.due ?? null,
    });
  }
  candidates.sort((a, b) => compare(a, b, input.today));

  const used: Record<QueueCategory, number> = { article: 0, slice: 0 };
  const deferred: Record<QueueCategory, number> = { article: 0, slice: 0 };
  const entries: QueueEntry[] = [];

  for (const candidate of candidates) {
    if (entries.length >= input.quota.total) {
      deferred[candidate.category] += 1;
      continue;
    }
    if (used[candidate.category] >= input.quota[candidate.category]) {
      deferred[candidate.category] += 1;
      continue;
    }
    used[candidate.category] += 1;
    entries.push(candidate);
  }

  return { entries, deferred };
}
