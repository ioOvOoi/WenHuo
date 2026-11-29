/**
 * 条目树。父关系只在流水里（extract 事件），树由状态现算。
 *
 * 诊断函数不抛错：doctor 要能在一棵坏树上把所有问题列出来，
 * 而不是撞到第一个坏节点就崩。
 */

import type { NoteId, TopicState } from "./types.ts";

export interface TreeProblem {
  readonly id: NoteId;
  readonly message: string;
}

/** 父链：从自己到最上层。缺父或成环都抛错——调用方要的是确定的一条链。 */
export function pathToRoot(
  states: ReadonlyMap<NoteId, TopicState>,
  id: NoteId,
): TopicState[] {
  const out: TopicState[] = [];
  const seen = new Set<NoteId>();
  let current = states.get(id);
  if (!current) throw new Error(`条目标识不存在：${id}`);
  for (;;) {
    if (seen.has(current.id)) throw new Error(`父链存在环：${current.id}`);
    seen.add(current.id);
    out.push(current);
    if (current.parent === null) return out;
    const parent = states.get(current.parent);
    if (!parent) throw new Error(`父条目不存在：${current.parent}`);
    current = parent;
  }
}

/** 直接子条目。 */
export function childrenOf(
  states: ReadonlyMap<NoteId, TopicState>,
  id: NoteId,
): TopicState[] {
  const out: TopicState[] = [];
  for (const state of states.values()) {
    if (state.parent === id) out.push(state);
  }
  return out;
}

/**
 * 一棵树的所有问题，不抛错。
 * 只查结构：缺父、成环。重复 id 由调用方在拿到笔记列表时查。
 */
export function validateTree(states: ReadonlyMap<NoteId, TopicState>): TreeProblem[] {
  const problems: TreeProblem[] = [];
  for (const state of states.values()) {
    if (state.parent !== null && !states.has(state.parent)) {
      problems.push({ id: state.id, message: `父条目不存在：${state.parent}` });
    }
  }
  for (const state of states.values()) {
    const seen = new Set<NoteId>();
    let current: TopicState | undefined = state;
    while (current && current.parent !== null) {
      if (seen.has(current.id)) {
        problems.push({ id: state.id, message: `父链存在环：${current.id}` });
        break;
      }
      seen.add(current.id);
      current = states.get(current.parent);
    }
  }
  return problems;
}

/**
 * 一片切片被了结时，它的子条目升到它的父。目标为 null 表示升成文章。
 * 只算变更，不改入参。
 */
export function promotionFor(
  states: ReadonlyMap<NoteId, TopicState>,
  retiringId: NoteId,
): Map<NoteId, NoteId | null> {
  const retiring = states.get(retiringId);
  const out = new Map<NoteId, NoteId | null>();
  if (!retiring) return out;
  for (const child of childrenOf(states, retiringId)) {
    out.set(child.id, retiring.parent);
  }
  return out;
}
