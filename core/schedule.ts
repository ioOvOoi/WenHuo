/**
 * 阅读排程：一次阅读轮次喂给 FSRS-7 的评分是 good（ADR 0044）。
 *
 * 用户不打 again / hard / good / easy。good 表示「这一轮读完了」，
 * 间隔仍是稀释，公式换成 FSRS-7。卡片的真实评分在 core/project.ts。
 */

import { addDays, daysBetween } from "./day.ts";
import { nextIntervalDays, nextMemory, type MemoryState } from "./fsrs.ts";
import type { Grade, TopicState } from "./types.ts";

/** 阅读轮次写入流水、也是旧流水缺省重放时使用的评分。 */
export const READ_GRADE: Grade = "good";

export interface Transition {
  readonly state: TopicState;
  /** 这一轮之前的间隔，写进 read 事件，供重放复现。 */
  readonly intervalBefore: number | null;
  /** 距上次阅读的天数。第一次为 0。写进 read 事件。 */
  readonly elapsed: number;
}

function memoryOf(state: TopicState): MemoryState | null {
  if (
    state.stability === null ||
    state.stabilityFast === null ||
    state.difficulty === null
  ) {
    return null;
  }
  return {
    stability: state.stability,
    stabilityFast: state.stabilityFast,
    difficulty: state.difficulty,
  };
}

/** 用一次已经确定的 elapsed 与评分推进主题。 */
export function scheduleRead(
  state: TopicState,
  day: string,
  elapsed: number,
  grade: Grade = READ_GRADE
): TopicState {
  const memory = nextMemory(memoryOf(state), Math.max(0, elapsed), grade);
  const interval = nextIntervalDays(memory);
  return {
    ...state,
    reps: state.reps + 1,
    last: day,
    due: addDays(day, interval),
    intervalDays: interval,
    stability: memory.stability,
    stabilityFast: memory.stabilityFast,
    difficulty: memory.difficulty,
  };
}

/**
 * 读一轮之后的状态。
 * 第一次 elapsed 为 0；之后是今天距上次阅读日的天数。评分固定 good。
 */
export function readTopic(state: TopicState, day: string): Transition {
  const intervalBefore = state.intervalDays;
  const elapsed =
    state.last === null ? 0 : Math.max(0, daysBetween(state.last, day));
  return {
    state: scheduleRead(state, day, elapsed, READ_GRADE),
    intervalBefore,
    elapsed,
  };
}
