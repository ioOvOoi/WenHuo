# 08 输出流与 `--json` 字段名对齐

- 阻塞于：03
- 依据：`SPEC.md` 硬规则 6；`docs/reviews/2026-11-30-standards.md` 与 `-spec.md` 第 7 条
- 验收：`wh next` 的标题走 stdout；`wh later --json` 的键里有 `due`，没有 `dueBefore` / `postponedTo`

## 现状

三处违反硬规则 6「人读输出写 stdout，错误写 stderr；`--json` 字段名与 core 类型同名」：

| 位置 | 违反什么 |
| --- | --- |
| `cli/commands.ts:218` | `readOnce` 把轮次标题写进 stderr，那是人读输出 |
| `cli/commands.ts:304-307` | `later --json` 吐 `dueBefore` / `postponedTo`，core 里叫 `due` |
| `cli/commands.ts:307` | 同上，`days` 与 `dueBefore` 混在一起，读者分不清哪个是重放后的状态 |

## 要改成什么

- `readOnce` 的标题走 `out()`，与正文同一条流。
- `later --json` 输出 `{ id, path, days, due }`，`due` 是推后之后的到期日。要表达「推之前是什么」就再加一个 `dueBefore` 并在票 03 的契约表里登记，不能临时起名。

## 边界

改 `cli/commands.ts` 的 `readOnce` 与 `commandLater`。同步 `cli/contract.ts` 的字段表（票 03 建）。

`cli/cli.test.ts` 现有的 `--json` 断言要跟着改，不得只改实现不改测试。
