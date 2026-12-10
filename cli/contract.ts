/**
 * 命令面契约。删一个名字必须同时改这里和测试（ADR 0039）。
 * 分发表在 cli/run.ts，两边不等测试就红。
 *
 * --json 的键也在这张表上。和 core 同名的键用类型收住，
 * 信封上多出来的键靠实测：多一个少一个都红。
 */

import type {
  ExtractEvent,
  PostponeEvent,
  ReadEvent,
} from "../core/journal.ts";
import type { QueueCategory, QueueEntry } from "../core/queue.ts";
import type {
  CardCut,
  FlipFace,
  GradeResult,
  Note,
  Quota,
  ReviewFace,
  TopicState,
} from "../core/types.ts";

export const COMMANDS = [
  "queue",
  "next",
  "cut",
  "later",
  "done",
  "read",
  "point",
  "extract",
  "priority",
  "retire",
  "doctor",
  "init",
  "card",
  "review",
  "flip",
  "grade",
  "box",
  "occlude",
  "scan",
  "strand",
  "triage",
  "auto-postpone",
  "mercy",
  "subset",
  "browse",
  "tree",
  "stats",
  "forget",
  "remember",
  "origin",
  "draw",
  "mark",
] as const;

type Exact<A extends string, B extends string> = [Exclude<A, B>] extends [never]
  ? [Exclude<B, A>] extends [never]
    ? true
    : false
  : false;

function exact<A extends string, B extends string>(_match: Exact<A, B>): void {}

/** 队列条目原样倒出 QueueEntry，不改名、不多给字段。 */
export const QUEUE_ENTRY_FIELDS = [
  "id",
  "path",
  "category",
  "priority",
  "due",
] as const;
exact<keyof QueueEntry, (typeof QUEUE_ENTRY_FIELDS)[number]>(true);

/** 配额原样倒出 Quota。 */
export const QUOTA_FIELDS = ["article", "card", "slice", "total"] as const;
exact<keyof Quota, (typeof QUOTA_FIELDS)[number]>(true);

/** 顺延条数的键就是队列的两类。 */
export const DEFERRED_FIELDS = ["article", "card", "slice"] as const;
exact<QueueCategory, (typeof DEFERRED_FIELDS)[number]>(true);

/**
 * 每条命令 --json 的顶层键。
 * read / next 来自同一轮阅读。cut / done 分别走 extract / retire，键必须相同。
 * priority 的目录形式是另一套键，单独登记。
 */
export const JSON_FIELDS = {
  init: ["created", "root"],
  queue: ["deferred", "entries", "quota", "today"],
  doctor: [
    "articles",
    "cards",
    "findings",
    "leeches",
    "notes",
    "root",
    "slices",
    "unclaimed",
  ],
  finding: ["detail", "kind"],
  read: ["day", "due", "id", "intervalDays", "path", "reps"],
  next: ["day", "due", "id", "intervalDays", "path", "reps"],
  later: ["days", "due", "id", "path"],
  point: ["line", "path"],
  extract: ["cards", "created", "dryRun", "parent", "skipped"],
  cut: ["cards", "created", "dryRun", "parent", "skipped"],
  priority: ["id", "priority"],
  priorityDirectory: ["directory", "notes", "priority", "written"],
  retire: ["children", "id", "path", "retired"],
  done: ["children", "id", "path", "retired"],
  card: ["created", "parent", "skipped"],
  review: [
    "cloze",
    "due",
    "id",
    "intervalDays",
    "path",
    "leech",
    "prompt",
    "reps",
    "revealed",
  ],
  flip: ["answer", "cloze", "id", "path", "revealed"],
  grade: [
    "due",
    "elapsed",
    "grade",
    "id",
    "intervalDays",
    "leech",
    "path",
    "reps",
  ],
  box: ["cloze", "image", "path"],
  occlude: ["created", "image", "parent", "preview", "skipped"],
  scan: ["invalid", "missingImage", "missingJson"],
  strand: ["id", "name", "path", "quota"],
  triage: ["from", "held", "id", "path", "retired", "tier"],
  "auto-postpone": ["below", "days", "dryRun", "postponed", "skipped", "written"],
  mercy: ["days", "dryRun", "postponed", "skipped", "written"],
  laterBatch: ["below", "days", "dryRun", "postponed", "skipped", "written"],
  subset: ["cleared", "count", "mode", "paths", "query"],
  browse: ["filter", "notes"],
  tree: ["roots"],
  stats: ["done", "due", "leeches", "queued", "strands", "today"],
  forget: ["due", "id", "path", "retired", "tail"],
  remember: ["from", "id", "path", "retired"],
  origin: ["id", "line", "parent", "parentPath", "path", "source", "title"],
  draw: ["html", "image", "path", "saved"],
  mark: ["cards", "created", "marked", "path"],
} as const satisfies Record<
  (typeof COMMANDS)[number] | "finding" | "priorityDirectory" | "laterBatch",
  readonly string[]
>;

type ReadJsonKey = (typeof JSON_FIELDS.read)[number];
type LaterJsonKey = (typeof JSON_FIELDS.later)[number];
type PointJsonKey = (typeof JSON_FIELDS.point)[number];
type PriorityJsonKey = (typeof JSON_FIELDS.priority)[number];

function coreName<T extends true>(_ok: T): void {}

coreName<
  ReadJsonKey extends keyof TopicState | keyof Note | keyof ReadEvent
    ? true
    : false
>(true);
coreName<
  LaterJsonKey extends keyof TopicState | keyof Note | keyof PostponeEvent
    ? true
    : false
>(true);
coreName<
  Exclude<PointJsonKey, "line"> extends keyof TopicState | keyof Note
    ? true
    : false
>(true);
coreName<PriorityJsonKey extends keyof TopicState ? true : false>(true);
coreName<
  "parent" extends (typeof JSON_FIELDS.extract)[number]
    ? "parent" extends keyof ExtractEvent
      ? true
      : false
    : false
>(true);
coreName<
  "id" | "path" | "retired" extends (typeof JSON_FIELDS.retire)[number]
    ? "path" extends keyof Note
      ? true
      : false
    : false
>(true);
exact<keyof ReviewFace, (typeof JSON_FIELDS.review)[number]>(true);
exact<keyof FlipFace, (typeof JSON_FIELDS.flip)[number]>(true);
exact<keyof GradeResult, (typeof JSON_FIELDS.grade)[number]>(true);
exact<keyof CardCut, (typeof JSON_FIELDS.card)[number]>(true);

/** `later --json` 的键。`due` 是推后之后的到期日。 */
export const LATER_JSON_FIELDS = JSON_FIELDS.later;
