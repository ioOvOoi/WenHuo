# 稍后读与复习：产品调研

## 一句话结论

借 Readwise 的那一个动作：**读到值得留的地方只打一个标记，标记既是留存也是入队；次日由队列按配额自动挑出，用户只按「留 / 弃」表态。** 切完不需要归档、建卡或指定日期。

## 产品对照

| 产品 | 今天读什么由谁定 | 读完的语义 | 是否接复习 | 数据在哪 |
|---|---|---|---|---|
| Readwise Reader | 用户。默认 Triage：新文档全进 Inbox，逐条删除、归档或移入 Later；也可换 Later→Shortlist→Archive。算法只做移动端 Home 顶部的 Daily Digest：混 Feed 与 Saved for Later 供 triage | Archive 手动，读完不自动 | 文档不复习；高亮流进 Readwise | Readwise 云；Obsidian 插件导出 md |
| Readwise（高亮） | 算法。某文档出现概率 ≈ 它的高亮数 ÷ 总高亮数；Mastery 卡按半衰期回炉（soon 7 天、later 14、someday 28，概率 ≤50% 才出现）。用户用 Frequency Tuning 按来源或单篇调频 | 无。每张卡只有 Keep / Discard / Master 三个表态 | 是。Daily Review 前半是未处理高亮，后半是 Mastery 卡 | 云，可导出 |
| Tolaria | 不适用。它不是阅读队列产品，也没有间隔重复（README 与代码检索都无此功能） | 无读完语义 | 否 | 本地 md + YAML frontmatter + Git |
| RemNote | 用户建卡（行内 `问题 == 答案`），算法排期。收益是卡能回到原笔记与来源 PDF；代价是学习曲线陡，复习被笔记系统挤到次要位置 | 无 | 是，卡与笔记同源 | RemNote 云（明文存储未确认） |
| Mochi | 用户。新卡先在 Learn 阶段逐张按 `SPACE`（Remembered）才进排期，`F` 是 Forgot；砍掉了四档评分、模板与牌组选项 | Archived 手动，卡片退出复习 | 是。复习只有 Forgot / Remembered 两键 | 云；Pro 才跨设备同步 |
| Polar | 用户。pagemark 标「读到哪」，不是「读完」 | pagemark + Archive | 1.x 有 Anki 兼容 flashcard；云化后产品停更 | 本地 PDF + 云同步 |
| Matter | 用户。Queue 里 swipe-to-archive，高亮集中在一处 | Archive | 无内建间隔重复（未确认） | 云 |
| Omnivore | 用户。Continue Reading 就是一个过滤器：`in:inbox is:reading` | Archived | 无 | 自托管；云 2024-11 关停 |
| Obsidian IR 插件 | 混合。用户给优先级数字（如 1.5），队列按优先级 + 到期排 | `Mark reviewed` 或 `Dismiss from future review` | 是，FSRS，四档评分 | vault 内 md + 插件数据库 |

## 三种「第二天自动出现」的实现

1. **标记即入池**：高亮本身就是入队，算法按占比与遗忘概率每日取几条。Readwise 在用。
2. **行内语法即建卡**：`==` 一敲完，卡已在队列。RemNote 在用；Polar 的 flashcard、Anki IR 插件的 extract 是同一形态。
3. **进度即队列项**：`Mark reviewed` 后间隔乘 A-Factor，自动排到下一次。SuperMemo 系在用，Obsidian IR 插件与 Plethora 照搬。

## 对我们意味着什么

1. 高亮已经是我们唯一的手势，别在它后面再加「排期」「建卡」。高亮 → 切片 → 入队应一次完成。Readwise 证明只留 Keep / Discard 就够；RemNote 同源的代价（人人先学一套大纲语法）说明入口越少越好。
2. 队列的解释要一句话说完。Readwise 直接把概率公式写在文档里；我们已有优先级加配额，界面上写「按优先级，今天 N 条」，不做黑箱。
3. 配额要小。Readwise 默认 5 条、可调 1–15（第三方记载，官方文档未写默认值），小到不会掉队。每日配额同理，先小后大。
4. 「读完」不自动了结。三家阅读器都靠手动 Archive，因为进度到 100% 不等于读完。我们保留显式「了结」，不按阅读点自动触发。

## 来源

- Readwise Docs：Library configuration（docs.readwise.io/reader/guides/workflows）、Reviewing Your Highlights、Mastery、Daily Digest
- Tolaria：README、tolaria.md/docs
- RemNote：flashcards-in-your-notes 页面；Yazu《RemNote and the notes-plus-cards dream》
- Mochi：docs/getting-started/reviewing-cards；Yazu《Mochi: the beauty of restraint》
- Polar：polar-docs Getting-Started、1.50 发布说明、productimpossible 的 Polar 史
- Matter：Library 2.0 更新页
- Omnivore：GitHub README、`packages/api/src/services/create_user.ts`
- Obsidian IR：gpanakkal/incremental-reading-obsidian README；Plethora、HelloWord 仓库
