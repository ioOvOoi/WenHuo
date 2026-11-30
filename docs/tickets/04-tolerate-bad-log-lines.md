# 04 流水读到坏行不许丢历史

- 依据：`docs/reviews/2026-11-30-spec.md` 第 1 条；`SPEC.md`「流水」一节
- 验收：`readlog.ndjson` 末尾留半行，`wh queue` 正常出队列，坏行进 `.bad`，警告写 stderr

## 现状

`core/log.ts:14` 的 `parseNdjson` 遇到坏行直接 `throw`。

`cli/store.ts:69-73` 的 `loadJournal` 捕获这个错误，然后 `problems.push(...)` —— **整份流水的历史事件全部丢失**。一篇读过的文章会重新出现在队列里，`reps`、`due`、优先级全部归零。

SPEC 写的是「最后一行不完整时截断到最后一个完整记录并记一条 problem，不锁死全库」。代码没这么做。

进程被杀时留下半行是常态，不是异常。

## 要改成什么

- 坏行**截断**，不整份丢弃。截断点之前的记录照常用。
- 坏行原文追加到 `<流水文件名>.bad`，带时间与前缀说明，便于事后人工捡回。
- stderr 打一行警告，说清是哪个文件第几行、丢了几条。
- 中间（非末尾）的坏行同样处理，但要说清「第 N 行坏了，之后的记录仍被读取」。

## 边界

改 `core/log.ts`（`parseNdjson` 增加一个宽松模式，或新增 `parseNdjsonLenient`）、`cli/store.ts` 的 `loadJournal`。

不动 `stringifyEntry` 与 `serializeLog`。

新增测试：末尾半行 → 前面的记录都在；中间坏行 → 后面的记录也在；坏行原文进了 `.bad`。保留一条严格模式的测试，`appendEvent` 仍要用严格解析。
