/**
 * 队列由状态派生，不落盘（ADR 0006）。
 *
 * 三类加一条总量：文章、切片、卡片。到期卡片排在主题前面。
 * 主题里先放现在读，再按线的配额交错，最后是不在线上的。
 * 撞到分项上限跳过这一类，撞到总量全部顺延。
 */

import {
  DEFAULT_PRIORITY,
  DEFAULT_STRAND_QUOTA,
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
  /** 线的每日配额。没有登记的线按 DEFAULT_STRAND_QUOTA。 */
  readonly strandQuota?: ReadonlyMap<string, number>;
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
  if (state?.held) return false;
  if (state?.readableFrom && state.readableFrom > today) return false;
  if (id !== null && readToday?.has(id)) return false;
  if (id !== null && fresh?.has(id)) return false;
  if (state?.due === null || state === undefined) return true;
  return state.due <= today;
}

function cardDue(card: CardState, today: string): boolean {
  if (card.retired || card.cloze === "") return false;
  if (card.due !== null && card.due > today) return false;
  return true;
}

interface Candidate extends QueueEntry {
  readonly lead: boolean;
  readonly strand: string | null;
  readonly joinedAt: number | null;
  readonly tail: boolean;
}

/**
 * 优先级仍是主键。同一优先级里，到期更早的仍在前。
 * 优先级和到期日都相同时，先进入流水的在前，路径只作最后的平局（ADR 0015 修订）。
 * 忘记过的条目排到同优先级的末尾。
 */
function byTopic(a: Candidate, b: Candidate, today: string): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.tail !== b.tail) return a.tail ? 1 : -1;
  const da = a.due ?? today;
  const db = b.due ?? today;
  if (da !== db) return da < db ? -1 : 1;
  const ja = a.joinedAt ?? Number.MAX_SAFE_INTEGER;
  const jb = b.joinedAt ?? Number.MAX_SAFE_INTEGER;
  if (ja !== jb) return ja < jb ? -1 : 1;
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

function asEntry(candidate: Candidate): QueueEntry {
  return {
    id: candidate.id,
    path: candidate.path,
    category: candidate.category,
    priority: candidate.priority,
    due: candidate.due,
  };
}

export function buildQueue(input: QueueInput): QueueResult {
  const cards: Candidate[] = [];
  const leads: Candidate[] = [];
  const stranded = new Map<string, Candidate[]>();
  const free: Candidate[] = [];

  for (const note of input.notes) {
    const card = note.id === null ? undefined : input.cards?.get(note.id);
    if (card && note.id !== null) {
      if (input.shownToday?.has(note.id)) continue;
      if (!cardDue(card, input.today)) continue;
      const topic = input.states.get(note.id);
      cards.push({
        id: note.id,
        path: note.path,
        category: "card",
        priority: card.priority,
        due: card.due,
        lead: false,
        strand: null,
        joinedAt: topic?.joinedAt ?? null,
        tail: topic?.tail ?? false,
      });
      continue;
    }
    if (note.id !== null && input.skip?.has(note.id)) continue;
    const state = note.id === null ? undefined : input.states.get(note.id);
    if (!isEligible(note.id, state, input.today, input.readToday, input.fresh))
      continue;
    const candidate: Candidate = {
      id: note.id,
      path: note.path,
      category: state ? kindOf(state) : "article",
      priority: state?.priority ?? DEFAULT_PRIORITY,
      due: state?.due ?? null,
      lead: state?.lead ?? false,
      strand: state?.strand ?? null,
      joinedAt: state?.joinedAt ?? null,
      tail: state?.tail ?? false,
    };
    if (candidate.lead) leads.push(candidate);
    else if (candidate.strand !== null) {
      const list = stranded.get(candidate.strand) ?? [];
      list.push(candidate);
      stranded.set(candidate.strand, list);
    } else free.push(candidate);
  }

  cards.sort((a, b) => byTopic(a, b, input.today));
  leads.sort((a, b) => byTopic(a, b, input.today));
  free.sort((a, b) => byTopic(a, b, input.today));
  for (const list of stranded.values()) {
    list.sort((a, b) => byTopic(a, b, input.today));
  }

  // 现在读先占名额。其余按线名轮流取，每条线每天不超过自己的配额。
  const taken = new Map<string, number>();
  for (const item of leads) {
    if (item.strand === null) continue;
    taken.set(item.strand, (taken.get(item.strand) ?? 0) + 1);
  }
  // 码点顺序，不随系统语言变。乙（U+4E59）排在甲（U+7532）前面。
  const names = [...stranded.keys()].sort();
  const interleaved: Candidate[] = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (const name of names) {
      const cap = input.strandQuota?.get(name) ?? DEFAULT_STRAND_QUOTA;
      const used = taken.get(name) ?? 0;
      if (used >= cap) continue;
      const list = stranded.get(name);
      if (!list || list.length === 0) continue;
      const next = list.shift();
      if (!next) continue;
      interleaved.push(next);
      taken.set(name, used + 1);
      progress = true;
    }
  }

  const ordered = [...cards, ...leads, ...interleaved, ...free];
  const usedCount: Record<QueueCategory, number> = {
    article: 0,
    slice: 0,
    card: 0,
  };
  const deferred: Record<QueueCategory, number> = {
    article: 0,
    slice: 0,
    card: 0,
  };
  const entries: QueueEntry[] = [];

  for (const candidate of ordered) {
    if (entries.length >= input.quota.total) {
      deferred[candidate.category] += 1;
      continue;
    }
    if (usedCount[candidate.category] >= input.quota[candidate.category]) {
      deferred[candidate.category] += 1;
      continue;
    }
    usedCount[candidate.category] += 1;
    entries.push(asEntry(candidate));
  }

  for (const list of stranded.values()) {
    for (const leftover of list) deferred[leftover.category] += 1;
  }

  return { entries, deferred };
}
