/**
 * 命令面契约。删一个名字必须同时改这里和测试（ADR 0039）。
 * 分发表在 cli/run.ts，两边不等测试就红。
 */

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
] as const;

/**
 * `later --json` 的键。`due` 与 TopicState.due 同名，是推后之后的到期日。
 * 不另起 dueBefore / postponedTo（硬规则 6）。
 */
export const LATER_JSON_FIELDS = ["id", "path", "days", "due"] as const;
