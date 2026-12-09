/** 笔记的稳定标识。写在 frontmatter 的 `wh: <id>` 一行里，改名不变。 */
export type NoteId = string;

/** 卡片评分四档。主题阅读不评分，只有卡片用（ADR 0008、0043）。 */
export type Grade = "again" | "hard" | "good" | "easy";

/** 缺省优先级。ADR 0030：优先级只在流水里，未出现时用这个值。 */
export const DEFAULT_PRIORITY = 50;

/** 阅读间隔倍数。ADR 0029：固定 2.0，等有真实流水再定公式。 */
export const DEFAULT_A_FACTOR = 2.0;

/**
 * 从磁盘读到的一篇笔记。
 * 只有 id 存在笔记里，其余状态一律从流水重放得出（ADR 0030）。
 */
export interface Note {
  /** 库内相对路径，始终用 / 分隔。是别名，不是身份。 */
  readonly path: string;
  /** 没有 `wh:` 行就是 null，表示还没被认领。 */
  readonly id: NoteId | null;
  /** frontmatter 之后的正文，原样未归一化。 */
  readonly body: string;
}

/**
 * 从流水重放出来的当前状态。不落盘，每次现算。
 */
export interface TopicState {
  readonly id: NoteId;
  /** 父条目的 id。文章为 null。 */
  readonly parent: NoteId | null;
  /** 0 到 100，越小越先。 */
  readonly priority: number;
  /** 了结。笔记还在，不再进队列。 */
  readonly retired: boolean;
  /** 上次读的日期，YYYY-MM-DD。没有读过为 null。 */
  readonly last: string | null;
  /** 下次到期日。null 表示立刻可读。 */
  readonly due: string | null;
  /** 读过的轮数。 */
  readonly reps: number;
  /** 上一轮的间隔天数，供下一轮乘 A-Factor。没有读过为 null。 */
  readonly intervalDays: number | null;
}

/** 每日配额。文章与切片两个分项，加一条总量。 */
export interface Quota {
  readonly article: number;
  readonly slice: number;
  readonly total: number;
}

/** 默认配额。数字是起点，靠实际使用调。 */
export const DEFAULT_QUOTA: Quota = {
  article: 10,
  slice: 30,
  total: 40,
};

/** 全新的状态：未读、优先级缺省、未了结。 */
export function initialState(id: NoteId): TopicState {
  return {
    id,
    parent: null,
    priority: DEFAULT_PRIORITY,
    retired: false,
    last: null,
    due: null,
    reps: 0,
    intervalDays: null,
  };
}

/** 文章还是切片，由有没有父决定。卡片不走这条，见 CardState。 */
export function kindOf(state: TopicState): "article" | "slice" {
  return state.parent === null ? "article" : "slice";
}

/**
 * 一张卡片此刻的记忆状态。由 card 与 grade 事件重放得出。
 * stability 三字段是 FSRS 的私有状态，只活在这次重放里，不写进 frontmatter。
 */
export interface CardState {
  readonly id: NoteId;
  /** 从哪篇笔记收来的。 */
  readonly parent: NoteId;
  /** 挖空编号，如 c1。同一编号的多个空共用这一张。 */
  readonly cloze: string;
  readonly priority: number;
  readonly retired: boolean;
  /** null 表示新卡，今天就该复习。 */
  readonly due: string | null;
  readonly reps: number;
  readonly intervalDays: number | null;
  /** 上次评分的日期。没有评过为 null。 */
  readonly last: string | null;
  readonly stability: number | null;
  readonly stabilityFast: number | null;
  readonly difficulty: number | null;
}

/** `wh review` 打出来的题面。不含答案。 */
export interface ReviewFace {
  readonly id: NoteId;
  readonly path: string;
  readonly cloze: string;
  readonly due: string | null;
  readonly reps: number;
  readonly intervalDays: number | null;
  readonly prompt: string;
  readonly revealed: false;
}

/** `wh flip` 揭开之后的答案。 */
export interface FlipFace {
  readonly id: NoteId;
  readonly path: string;
  readonly cloze: string | null;
  readonly answer: string;
  readonly revealed: true;
}

/** `wh grade` 记下一档评分之后的到期日。 */
export interface GradeResult {
  readonly id: NoteId;
  readonly path: string;
  readonly grade: Grade;
  readonly due: string;
  readonly intervalDays: number;
  readonly reps: number;
  readonly elapsed: number;
}

/** `wh card` 从一篇里收出的卡片。 */
export interface CardCut {
  readonly parent: NoteId;
  readonly created: readonly string[];
  readonly skipped: number;
}
