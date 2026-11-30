# 09 清掉写死的常量、错引的 ADR、术语表的「日志」

- 依据：`docs/reviews/2026-11-30-standards.md` 的 (a) 与 (b) 两段
- 验收：`npm run check` 全绿，且 `rg "写死的 50|日志" core cli` 只剩术语表自己提到它

## 现状

八处，都是小账，但会误导下一个读者：

| 位置 | 问题 |
| --- | --- |
| `core/queue.ts:71` | 写死 `50`，没用 `DEFAULT_PRIORITY` |
| `core/log.ts:2` | 注释写「日志」，`GLOSSARY.md` 把该词标为 `_Avoid_`（应为「流水」） |
| `core/journal.ts:89` | 同上 |
| `core/journal.ts:50` | 注释引 ADR 0032，应为 0033（推迟） |
| `core/queue.ts:29` | 注释引 ADR 0032，应为 0034（次日入队） |
| `cli/format.ts:2` | 注释引 ADR 0032，应为 0035（终端呈现）；且 0038 已被 0041 取代 |
| `cli/run.ts:184` | 无用的 `out` 重导出（Middle Man） |
| `cli/format.ts:32-36` | `plain` 分支没有调用者（Speculative Generality） |

另外 `docs/reviews` 里记着一条：提交 `101e4c3` 用了 `ci(repo):`，而 `AGENTS.md` 只允许 `feat fix docs refactor test chore`。已发生，不改历史，但要在 `AGENTS.md` 里把此事记为已知偏差，避免下次再犯。

## 要改成什么

逐条改。`cli/format.ts` 的 `plain` 若确实无用则删；ADR 0041 已定核心不呈现，`format.ts` 长期要退场，但这一票不删它，只清死代码。

## 边界

只改注释、常量引用、死代码。不改行为。测试数不变（128）。
