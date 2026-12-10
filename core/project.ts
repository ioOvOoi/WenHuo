/**
 * 重放流水，得到每个条目此刻的状态（ADR 0028 / 0030）。
 *
 * 主题的阅读状态从 readlog 重放。卡片的记忆状态从 card 与 grade 重放（ADR 0043）。
 * 正文里有没有挖空标记，不参与这里的判断。
 */

import { addDays, dayKey, daysBetween } from "./day.ts";
import { nextIntervalDays, nextMemory } from "./fsrs.ts";
import type { Event, GradeEvent, ReadEvent } from "./journal.ts";
import { READ_GRADE, scheduleRead } from "./schedule.ts";
import {
  DEFAULT_STRAND_QUOTA,
  LEECH_LAPSES,
  initialState,
  type CardState,
  type Grade,
  type NoteId,
  type TopicState,
} from "./types.ts";

export interface Projection {
  /** id → 当前状态。只含有过事件的 id。 */
  readonly states: Map<NoteId, TopicState>;
  /** 切片是哪个日子切出来的。用于「次日才入队」。卡片不记在这里。 */
  readonly born: Map<NoteId, string>;
  /** 卡片。只来自 card 事件，评分在这上面推进。 */
  readonly cards: Map<NoteId, CardState>;
  /** 线的名字 → 每日配额。 */
  readonly strands: Map<string, number>;
}

function blankCard(
  id: NoteId,
  parent: NoteId,
  cloze: string,
  priority: number
): CardState {
  return {
    id,
    parent,
    cloze,
    priority,
    retired: false,
    due: null,
    reps: 0,
    intervalDays: null,
    last: null,
    stability: null,
    stabilityFast: null,
    difficulty: null,
    lapses: 0,
    leech: false,
  };
}

/** 按一条评分推进卡片。prev 的记忆状态为空表示新卡。 */
function applyGrade(card: CardState, event: GradeEvent): CardState {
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
  const elapsed = Number.isFinite(event.elapsed)
    ? Math.max(0, event.elapsed)
    : 0;
  const memory = nextMemory(prev, elapsed, event.grade);
  const intervalDays = nextIntervalDays(memory);
  const day = dayKey(event.at);
  const lapses = event.grade === "again" ? card.lapses + 1 : 0;
  return {
    ...card,
    reps: card.reps + 1,
    last: day,
    due: addDays(day, intervalDays),
    intervalDays,
    stability: memory.stability,
    stabilityFast: memory.stabilityFast,
    difficulty: memory.difficulty,
    lapses,
    leech: lapses >= LEECH_LAPSES,
  };
}

const GRADES: readonly Grade[] = ["again", "hard", "good", "easy"];

function asGrade(value: Grade | undefined): Grade {
  return value !== undefined && GRADES.includes(value) ? value : READ_GRADE;
}

/** 旧 read 事件没有 elapsed 时，用上次阅读日到这一天的间隔。 */
function elapsedOf(
  state: TopicState,
  day: string,
  recorded: number | undefined
): number {
  if (typeof recorded === "number" && Number.isFinite(recorded)) {
    return Math.max(0, recorded);
  }
  if (state.last === null) return 0;
  return Math.max(0, daysBetween(state.last, day));
}

function put(
  states: Map<NoteId, TopicState>,
  id: NoteId,
  at?: number
): TopicState {
  const existing = states.get(id);
  if (existing) {
    if (existing.joinedAt === null && at !== undefined) {
      const stamped = { ...existing, joinedAt: at };
      states.set(id, stamped);
      return stamped;
    }
    return existing;
  }
  const fresh = { ...initialState(id), joinedAt: at ?? null };
  states.set(id, fresh);
  return fresh;
}

/** 重放全部事件。顺序即数组顺序；调用方负责按时间排好。 */
export function projectTopics(events: readonly Event[]): Projection {
  const states = new Map<NoteId, TopicState>();
  const born = new Map<NoteId, string>();
  const cards = new Map<NoteId, CardState>();
  const strands = new Map<string, number>();
  // 评分若写在 card 事件之前，先攒着，等卡片出生再补上。
  const earlyGrades = new Map<NoteId, GradeEvent[]>();

  for (const event of events) {
    switch (event.kind) {
      case "read": {
        const state = put(states, event.id, event.at);
        const elapsed = elapsedOf(state, event.day, event.elapsed);
        states.set(
          event.id,
          scheduleRead(state, event.day, elapsed, asGrade(event.grade))
        );
        break;
      }
      case "extract": {
        const parent = put(states, event.parent, event.at);
        states.set(event.parent, parent);
        const child = put(states, event.child, event.at);
        states.set(event.child, {
          ...child,
          parent: event.parent,
          priority: parent.priority,
          held: parent.held,
          readableFrom: parent.readableFrom,
          lead: parent.lead,
        });
        born.set(event.child, dayKey(event.at));
        break;
      }
      case "postpone": {
        const state = put(states, event.id, event.at);
        const base = state.due ?? dayKey(event.at);
        const days = Math.max(1, Math.round(event.days));
        states.set(event.id, {
          ...state,
          due: addDays(base, days),
          intervalDays: (state.intervalDays ?? 0) + days,
        });
        const postponed = cards.get(event.id);
        if (postponed) {
          const cardBase = postponed.due ?? dayKey(event.at);
          cards.set(event.id, {
            ...postponed,
            due: addDays(cardBase, days),
            intervalDays: (postponed.intervalDays ?? 0) + days,
          });
        }
        break;
      }
      case "priority": {
        const state = put(states, event.id, event.at);
        const value = Math.min(100, Math.max(0, Math.round(event.value)));
        states.set(event.id, { ...state, priority: value });
        const card = cards.get(event.id);
        if (card) cards.set(event.id, { ...card, priority: value });
        break;
      }
      case "retire": {
        const state = put(states, event.id, event.at);
        states.set(event.id, { ...state, retired: true });
        const card = cards.get(event.id);
        if (card) cards.set(event.id, { ...card, retired: true });
        break;
      }
      case "point":
      case "show":
      case "flip":
        // 阅读点在正文里。show / flip 只标记「看过题面、揭过答案」，不改排程。
        break;
      case "card": {
        const parent = put(states, event.parent, event.at);
        states.set(event.parent, parent);
        const child = put(states, event.child, event.at);
        const priority = parent.priority;
        states.set(event.child, {
          ...child,
          parent: event.parent,
          priority,
        });
        let card = blankCard(event.child, event.parent, event.cloze, priority);
        const queued = earlyGrades.get(event.child);
        if (queued) {
          for (const grade of queued) card = applyGrade(card, grade);
          earlyGrades.delete(event.child);
        }
        cards.set(event.child, card);
        break;
      }
      case "grade": {
        const card = cards.get(event.id);
        if (!card) {
          const queued = earlyGrades.get(event.id) ?? [];
          queued.push(event);
          earlyGrades.set(event.id, queued);
          break;
        }
        cards.set(event.id, applyGrade(card, event));
        break;
      }
      case "strand": {
        const name = event.name.trim();
        if (name === "") break;
        const raw = Number(event.quota);
        const quota = Number.isFinite(raw)
          ? Math.max(1, Math.round(raw))
          : DEFAULT_STRAND_QUOTA;
        strands.set(name, quota);
        break;
      }
      case "assign": {
        const state = put(states, event.id, event.at);
        const name = event.strand.trim();
        states.set(event.id, { ...state, strand: name === "" ? null : name });
        if (name !== "" && !strands.has(name)) {
          strands.set(name, DEFAULT_STRAND_QUOTA);
        }
        break;
      }
      case "triage": {
        const state = put(states, event.id, event.at);
        const tier = event.tier as string;
        if (tier === "drop") {
          states.set(event.id, {
            ...state,
            retired: true,
            held: false,
            lead: false,
            readableFrom: null,
          });
          const card = cards.get(event.id);
          if (card) cards.set(event.id, { ...card, retired: true });
          break;
        }
        if (tier === "later") {
          states.set(event.id, {
            ...state,
            held: true,
            lead: false,
            readableFrom: null,
          });
          break;
        }
        if (tier === "now" || tier === "today" || tier === "week") {
          states.set(event.id, {
            ...state,
            held: false,
            lead: tier === "now",
            readableFrom: event.from,
          });
        }
        break;
      }
      case "forget": {
        const state = put(states, event.id, event.at);
        states.set(event.id, {
          ...state,
          last: null,
          due: null,
          reps: 0,
          intervalDays: null,
          stability: null,
          stabilityFast: null,
          difficulty: null,
          tail: true,
          joinedAt: event.at,
        });
        const card = cards.get(event.id);
        if (card) {
          cards.set(
            event.id,
            {
              ...blankCard(card.id, card.parent, card.cloze, card.priority),
              retired: card.retired,
            }
          );
        }
        break;
      }
      case "remember": {
        const state = put(states, event.id, event.at);
        states.set(event.id, {
          ...state,
          retired: false,
          held: false,
          lead: false,
          readableFrom: event.from,
        });
        const card = cards.get(event.id);
        if (card) cards.set(event.id, { ...card, retired: false });
        break;
      }
    }
  }

  return { states, born, cards, strands };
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
