# 02 阅读点改成正文里一行 HTML 注释

- 依据：ADR 0042
- 验收：`wh point <笔记>` 在光标处插入 `<!-- wh-point -->`，重复运行只留一行

## 现状

`cli/commands.ts` 的 `commandPoint` 接受 `<笔记> <原文>` 两个参数，把原文写进 `point` 事件的 `anchor` 字段（`core/journal.ts` 的 `PointEvent`）。重放时存进 `TopicState.read`。

这是 ADR 0036 的旧模型：一句原文当锚点。原文改一个字就失效。

## 要改成什么

阅读点是正文里单独一行 `<!-- wh-point -->`，标位置不标内容。

- `wh point <笔记>` 只接受一个参数：删掉文件里已有的这一行，插到新位置（默认文件末尾，将来接 nvim 时光标处）。
- 一篇最多一行；出现多行时认最后一行，其余删掉。
- 代码围栏（` ``` ` 与 `~~~`）内的不算。
- 找不到这一行 = 没有阅读点，从开头读，不报错。
- `point` 事件从流水里取消，或保留但不再读。**写进票里定**：建议保留事件类型但重放时忽略，理由与 `grade` 相同——类型在，第一批不用。

## 边界

改 `core/markers.ts`（新增 `findReadPoint` / `writeReadPoint`）、`cli/commands.ts` 的 `commandPoint`、`cli/run.ts` 的 `point` 分支。ADR 0042 已写。`core/journal.ts` 的 `PointEvent` 若删，要同步 `core/project.ts` 与测试。

新增测试：插入一行；重复运行只有一行；围栏里的不算；CRLF 与 BOM 保留。
