# 10 真实库首跑一天

- 阻塞于：01, 02, 04, 06
- 依据：简报「阶段 1 第 1 步：纯终端走完一天」
- 验收：在 `A:\Projects\NoteObsidian\3_渐进阅读\articles` 走完认领→读→切→推迟→了结→体检，`wh doctor` 零问题

## 现状

真实库只做过零写入的试跑：

- `wh queue --root ... --limit 8` 出 8 条 + 顺延 35 条
- `wh doctor --root ...` 45 篇全部未认领、零问题
- `wh priority herdr-nvim-pi 20 --root ...`（无 `--yes`）列出 9 篇并打印「加 --yes 才写入」

从未真正 `init` 过，也从未写过任何一篇。

## 要改成什么

这不是改代码，是验收。跑一遍并记录：

1. `wh init --root <那个目录>` → `.WenHuo/` 建好
2. `wh queue --root ...` → 看 45 篇如何排序。**这是入口阀门的真实检验**：45 篇全 P50 时按路径字母序，`herdr-nvim-pi/01…08` 会挤在前面，`技术美术入门` 整块被推迟。要不要先批量 `priority` 分组，是这一票要回答的问题。
3. `wh next` → 读第一篇
4. `wh cut` → 切一处高亮
5. `wh point` → 记阅读点
6. `wh later 2` → 推后
7. `wh done` → 了结
8. `wh doctor` → 全库体检

## 边界

不改代码。发现问题开新票。产出写进 `docs/reviews/` 一份首跑记录，含每步的实际输出与观察。

**不要**在真库里跑 `--yes` 的批量 `priority`，除非用户确认分组方案。
