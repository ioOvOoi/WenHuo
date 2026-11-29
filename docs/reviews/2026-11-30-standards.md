# Standards 评审（0f73c0d...7919d7e）

`npm run check` 128/128 通过。

## (a) 违反文档规范（硬违规）

- `cli/commands.ts:218`：轮次与到期日写入 `stderr`，违反 `SPEC.md` 硬规则 6「人读输出写 stdout」。
- `cli/commands.ts:306`：`--json` 输出 `dueBefore`/`postponedTo`，`core` 类型里叫 `due`，违反硬规则 6「字段名与 core 同名」。
- `cli/store.ts:57-73`：坏行整档丢弃、`sort` 掩盖时间倒退，违反 `SPEC.md` 流水规则「报到行号」「倒退即报错」。
- `cli/run.ts:58`：`wh --json` 把选项当命令名，退出码 1，违反命令面「`wh` 等同 `wh queue`」。
- `core/log.ts:2`、`core/journal.ts:89`：注释用「日志」，`GLOSSARY.md` 把该词标为 _Avoid_（应为「流水」）。
- `core/journal.ts:50`（0032→0033）、`core/queue.ts:29`（0032→0034）、`cli/format.ts:2`（0032→0035）：注释引错 ADR。
- 提交 `101e4c3` 用 `ci(repo):`，`AGENTS.md` 的 `<type>` 只允许 `feat fix docs refactor test chore`。

## (b) 异味（判断题）

- **Duplicated Code** — `core/markers.ts:92-109` 与 `cli/format.ts:11,95-106` 各写一套围栏状态机；`cli/commands.ts:493-498` 重读流水，而 `library.events` 已在内存（同 `:263-274`）。
- **Speculative Generality** — `core/day.ts:37,42`、`core/journal.ts:90,105`、`core/log.ts:25`、`core/project.ts:101`、`core/tree.ts:16,77` 无生产调用方；`cli/format.ts:32-36` 的 `plain` 未使用。
- **Middle Man** — `cli/run.ts:184` 无用的 `out` 重导出；`cli/commands.ts:276-290` 两个转发命令各多扫一次库。
- **Primitive Obsession** — `core/queue.ts:71` 写死 `50`，未用 `DEFAULT_PRIORITY`。
- **Divergent Change** — `cli/commands.ts` 单文件混 12 条命令、路径解析、ID 写入与排版。
