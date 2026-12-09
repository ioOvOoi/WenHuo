/**
 * 今天该复习哪些卡片。纯计算：到期与否已经在重放里算完。
 */

import type { CardState, Note, NoteId } from "./types.ts";

export interface DueCard {
  readonly card: CardState;
  readonly path: string;
}

/** 未了结、已到期（新卡的 due 为 null，算到期）的卡片，按优先级再按路径。 */
export function dueCards(
  cards: ReadonlyMap<NoteId, CardState>,
  notes: readonly Note[],
  today: string
): DueCard[] {
  const byId = new Map<NoteId, string>();
  for (const note of notes) {
    if (note.id !== null) byId.set(note.id, note.path);
  }
  const out: DueCard[] = [];
  for (const card of cards.values()) {
    if (card.retired || card.cloze === "") continue;
    if (card.due !== null && card.due > today) continue;
    const path = byId.get(card.id);
    if (path === undefined) continue;
    out.push({ card, path });
  }
  out.sort((a, b) => {
    if (a.card.priority !== b.card.priority) {
      return a.card.priority - b.card.priority;
    }
    const da = a.card.due ?? today;
    const db = b.card.due ?? today;
    if (da !== db) return da < db ? -1 : 1;
    if (a.path !== b.path) return a.path < b.path ? -1 : 1;
    if (a.card.cloze === b.card.cloze) return 0;
    return a.card.cloze < b.card.cloze ? -1 : 1;
  });
  return out;
}
