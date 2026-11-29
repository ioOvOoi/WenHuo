/**
 * FSRS-7 适配层。核心不自己实现调度公式，只用 ts-fsrs 提供的双痕模型。
 *
 * FSRS-7 的状态是三组数字：慢痕 stability、快痕 stabilityFast、难度 difficulty。
 * 换算法时改这一层，上层不动。
 */

import {
  FSRS7Algorithm,
  FSRS7_DEFAULT_WEIGHTS,
  FSRS7_MODEL_BOUNDS,
} from "ts-fsrs/models/fsrs-7";
import type { Grade } from "./types.ts";

export interface MemoryState {
  readonly stability: number;
  readonly stabilityFast: number;
  readonly difficulty: number;
}

/** 评分到 FSRS 的四档。 */
const RATING: Record<Grade, number> = {
  again: 1,
  hard: 2,
  good: 3,
  easy: 4,
};

/** 目标保持率。FSRS 的默认值，先不开放配置。 */
export const DESIRED_RETENTION = 0.9;

function algorithm(): FSRS7Algorithm {
  return new FSRS7Algorithm(FSRS7_DEFAULT_WEIGHTS, FSRS7_MODEL_BOUNDS);
}

let cached: FSRS7Algorithm | null = null;

function algo(): FSRS7Algorithm {
  cached ??= algorithm();
  return cached;
}

/** 从零开始的第一步。 */
export function firstMemory(grade: Grade): MemoryState {
  return algo().next_state(null, 0, RATING[grade]);
}

/** 按评分推进一次。prev 为 null 表示新条目。 */
export function nextMemory(prev: MemoryState | null, elapsedDays: number, grade: Grade): MemoryState {
  return algo().next_state(prev, Math.max(0, elapsedDays), RATING[grade]);
}

/** 按目标保持率算出下一次间隔，最少一天。 */
export function nextIntervalDays(state: MemoryState, retention = DESIRED_RETENTION): number {
  const raw = algo().next_interval(state, retention);
  if (!Number.isFinite(raw)) return 1;
  return Math.max(1, Math.round(raw));
}
