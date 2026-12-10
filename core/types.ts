/** 笔记的稳定标识。写在 frontmatter 的 `wh: <id>` 一行里，改名不变。 */
export type NoteId = string;

/** 卡片评分四档。主题阅读不评分，只有卡片用（ADR 0008、0043）。 */
export type Grade = "again" | "hard" | "good" | "easy";

/** 缺省优先级。ADR 0030：优先级只在流水里，未出现时用这个值。 */
export const DEFAULT_PRIORITY = 50;

/**
 * 连续评 again 达到这次数，记为顽固卡。
 * 一次非 again 把连续计数归零（ADR 0012）。
 */
export const LEECH_LAPSES = 3;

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
  /** 上一轮 FSRS 算出的间隔天数。没有读过为 null。推迟会把它同幅加长，但不改记忆状态。 */
  readonly intervalDays: number | null;
  /** FSRS-7 的慢痕。没有读过为 null。只活在重放里，不写 frontmatter。 */
  readonly stability: number | null;
  /** FSRS-7 的快痕。 */
  readonly stabilityFast: number | null;
  /** FSRS-7 的难度。 */
  readonly difficulty: number | null;
  /** 稍后：不进队列，直到再分诊提升（ADR 0013）。 */
  readonly held: boolean;
  /** 可读起始日。晚于今天不进队列。null 表示不设这道门。 */
  readonly readableFrom: string | null;
  /** 现在读：排在其他主题前面，仍在到期卡片之后（ADR 0013）。 */
  readonly lead: boolean;
  /** 所属的线。至多一条，null 表示不在任何线里（ADR 0009）。 */
  readonly strand: string | null;
  /** 第一次进入流水的时间。同一优先级内先来先读用它，不替代优先级。 */
  readonly joinedAt: number | null;
  /** 忘记之后排到同优先级的末尾，等着重新学。 */
  readonly tail: boolean;
}

/** 每日配额。文章、切片、卡片三个分项，加一条总量。 */
export interface Quota {
  readonly article: number;
  readonly slice: number;
  readonly card: number;
  readonly total: number;
}

/** 默认配额。数字是起点，靠实际使用调。卡片先占位，免得复习被新阅读埋掉。 */
export const DEFAULT_QUOTA: Quota = {
  article: 10,
  slice: 30,
  card: 20,
  total: 60,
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
    stability: null,
    stabilityFast: null,
    difficulty: null,
    held: false,
    readableFrom: null,
    lead: false,
    strand: null,
    joinedAt: null,
    tail: false,
  };
}

/** 线没有单独声明配额时，每天只放一条，避免一条线占满队列。 */
export const DEFAULT_STRAND_QUOTA = 1;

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
  /** 连续 again 的次数。非 again 归零。 */
  readonly lapses: number;
  /** 连续 again 达到 LEECH_LAPSES。只是提示，不自动改写、不退出队列。 */
  readonly leech: boolean;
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
  readonly leech: boolean;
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
  readonly leech: boolean;
}

/** `wh card` 从一篇里收出的卡片。 */
export interface CardCut {
  readonly parent: NoteId;
  readonly created: readonly string[];
  readonly skipped: number;
}
