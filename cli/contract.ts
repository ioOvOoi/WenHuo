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
