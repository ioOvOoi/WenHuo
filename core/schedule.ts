/**
 * 阅读排程：只有一条公式，A-Factor 固定（ADR 0029）。
 *
 * 卡片走 FSRS，重放在 core/project.ts，复习命令在 cli。
 */

import { addDays } from "./day.ts";
import { nextInterval } from "./project.ts";
import { DEFAULT_A_FACTOR, type TopicState } from "./types.ts";

export interface Transition {
  readonly state: TopicState;
  /** 这一轮之前的间隔，写进 read 事件，供重放复现。 */
  readonly intervalBefore: number | null;
}

/**
 * 读一轮之后的状态。
 * 间隔 = 上次间隔 × A-Factor，至少 1 天；首次读按 1 天起算。
 */
export function readTopic(
  state: TopicState,
  day: string,
  aFactor: number = DEFAULT_A_FACTOR
): Transition {
  const intervalBefore = state.intervalDays;
  const interval = nextInterval(intervalBefore, aFactor);
  return {
    state: {
      ...state,
      reps: state.reps + 1,
      last: day,
      due: addDays(day, interval),
      intervalDays: interval,
    },
    intervalBefore,
  };
}
