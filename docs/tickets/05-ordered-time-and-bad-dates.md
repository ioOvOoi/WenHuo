# 05 时间倒退与非法日期要报错

- 阻塞于：04
- 依据：`docs/reviews/2026-11-30-spec.md` 第 2、3 条；`SPEC.md`「流水」与 `wh doctor` 两节
- 验收：`wh doctor` 在流水时间倒退时非零退出；坏日期的笔记被报出来而不是崩溃

## 现状

两处：

**① 时间倒退没人查。** `core/journal.ts` 有 `assertOrdered`，但 `cli/store.ts:75` 的 `loadJournal` 从不调用它，而是直接 `events.sort((a, b) => a.at - b.at)` —— 用排序把问题掩盖掉。SPEC 写的是「时间必须递增，倒退即报错」。

**② `wh doctor` 不查非法日期。** SPEC 写的是「报重复 id、缺父、非法日期、已消失的 id、坏行」，`cli/commands.ts:133-164` 的 `commandDoctor` 没检查 `day` 字段是否合法。碰到坏日期会在重放 `addDays` 处直接崩，而不是报出来。

## 要改成什么

- `loadJournal` 调用 `assertOrdered`，倒退即抛 `CliError`，消息里带文件名与两条事件的时间。
- 排序改为「只校验不乱序」——既然要求递增，就不该需要排序。
- `commandDoctor` 增加非法日期检查：遍历每个 `read` 事件的 `day`、每个 `extract` 的 `dayKey(at)`，用 `core/day.ts` 的 `isDay` 判定。

## 边界

改 `cli/store.ts` 的 `loadJournal`、`cli/commands.ts` 的 `commandDoctor`。可能要在 `core/project.ts` 的重放里对坏日期做防御（`addDays` 收到非法输入时不要抛，而是跳过并记一条）。

新增测试：倒退的事件 → 报错；坏日期 → doctor 报出来；两者都不让 `wh queue` 崩。
