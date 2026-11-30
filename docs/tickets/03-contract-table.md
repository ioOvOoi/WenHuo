# 03 契约是一张表，测试盯着它不许漂

- 依据：ADR 0039
- 验收：`npm run check` 里有一条测试，手删 `cli/contract.ts` 里任一个命令名就变红

## 现状

命令面只在三处重复：`cli/run.ts` 的 `switch`、`cli/run.ts` 的 `HELP` 字符串、`SPEC.md` 的命令表。三处没有任何自动对账。

已经漂过两次（`docs/reviews/2026-11-30-spec.md` 第 6 条）：

- `SPEC.md` 列过 `wh rebuild`，`cli/run.ts` 里从来没有。
- 后来新增 `next` / `cut` / `done` / `later` 四个动词，靠手动同步。

`--json` 字段名也漂过：`later --json` 吐 `dueBefore` / `postponedTo`，而 core 类型里那个字段叫 `due`。

## 要改成什么

新建 `cli/contract.ts`：

```ts
export const COMMANDS = ["queue", "next", "cut", "later", "done", "read",
  "point", "extract", "priority", "retire", "doctor", "init"] as const;
```

两条断言：

1. `cli/run.ts` 的 `switch` 分支集合 === `COMMANDS`。做法：从一个导出的 `DISPATCH: Record<string, ...>` 取值。
2. 每条命令 `--json` 产出的键集合 === 该命令返回的 core 类型字段集合。

## 边界

新建 `cli/contract.ts`、`cli/contract.test.ts`。改 `cli/run.ts` 让分发从 `DISPATCH` 表读，不再用 `switch`（否则断言无从下手）。

不动 `cli/commands.ts` 里除 `--json` 输出形状之外的任何东西。
