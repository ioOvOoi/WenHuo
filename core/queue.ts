/**
 * 队列由状态派生，不落盘（ADR 0006）。
 *
 * 三类加一条总量：文章、切片、卡片。到期卡片排在主题前面。
 * 撞到分项上限跳过这一类，撞到总量全部顺延。
 */

import {
  DEFAULT_PRIORITY,
  kindOf,
  type CardState,
  type Note,
  type NoteId,
  type Quota,
  type TopicState,
} from "./types.ts";

export type QueueCategory = "article" | "slice" | "card";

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
  /** 今天才切出来的切片，次日才入队（ADR 0034）。卡片不受这条约束。 */
  readonly fresh?: ReadonlySet<NoteId>;
  /**
   * 这些 id 不按主题入队。
   * 若同时出现在 `cards` 里，则按卡片入队，不看正文。
   */
  readonly skip?: ReadonlySet<NoteId>;
  /** 卡片身份。只来自流水，不从正文推断。 */
  readonly cards?: ReadonlyMap<NoteId, CardState>;
  /** 今天已经出示过题面的卡片，当天不再出现。 */
  readonly shownToday?: ReadonlySet<NoteId>;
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

/** 回忆排在阅读前面：到期的卡片不该被新文章埋掉。 */
function rank(category: QueueCategory): number {
  return category === "card" ? 0 : 1;
}

function compare(a: QueueEntry, b: QueueEntry, today: string): number {
  const byKind = rank(a.category) - rank(b.category);
  if (byKind !== 0) return byKind;
  if (a.priority !== b.priority) return a.priority - b.priority;
  const da = a.due ?? today;
  const db = b.due ?? today;
  if (da !== db) return da < db ? -1 : 1;
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

function cardDue(card: CardState, today: string): boolean {
  if (card.retired || card.cloze === "") return false;
  if (card.due !== null && card.due > today) return false;
  return true;
}

export function buildQueue(input: QueueInput): QueueResult {
  const candidates: QueueEntry[] = [];
  for (const note of input.notes) {
    const card = note.id === null ? undefined : input.cards?.get(note.id);
    if (card && note.id !== null) {
      if (input.shownToday?.has(note.id)) continue;
      if (!cardDue(card, input.today)) continue;
      candidates.push({
        id: note.id,
        path: note.path,
        category: "card",
        priority: card.priority,
        due: card.due,
      });
      continue;
    }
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

  const used: Record<QueueCategory, number> = { article: 0, slice: 0, card: 0 };
  const deferred: Record<QueueCategory, number> = {
    article: 0,
    slice: 0,
    card: 0,
  };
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
