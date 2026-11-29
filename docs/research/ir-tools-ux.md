# 外部工具对照：Markdown 里的渐进阅读

## 各工具的最小闭环

**Incremental Writing（bjsi，2022 年后停更）**
数据：库内 `IW-Queues/IW-Queue.md` 一张表，列 Link/Priority/Notes/Interval/Next Rep，元素是笔记或块链接。
动作：Load queue → Current repetition → 读到哪算哪 → Next repetition；不想再见就 Dismiss（删行，笔记留着）。
归谁：Markdown 表格，用户能改也能改坏；设置另存 data.json。

**Incremental Reading（gpanakkal）**
数据：article → snippet → card 三层，都是 item，共用一条交错队列。snippet 与 card 各建独立笔记放进库内 `incremental-reading/`；原文里 snippet 处留高亮，card 用 `![[…]]` 嵌回原段落。排程在 SQLite。
动作：Import article → Learn → 读与摘 → Mark reviewed，或 Dismiss from future review。
归谁：插件目录私有，源笔记只多一个 source tag；文章立即到期，新 snippet 次日到期。

**obsidian-spaced-repetition（st3v3nmw）**
数据：卡片写在正文里（`问题::答案`、`==挖空==`），排程写成行内 `<!--SR:!2026-12-01,51,230-->` 或 frontmatter `sr-due/sr-interval/sr-ease`。
动作：按 deck 看今天到期的卡，翻面、评分。
归谁：状态随正文走，离开插件文字仍可读、注释看不见；没有队列，只有到期集合。

**Foliole**
数据：SQLite 主库加 Markdown 镜像，本地优先、无账号，可索引 Obsidian 笔记与 Readwise 导出。
动作：打开即给今日队列，读中抽取、挖空，评分推进（FSRS）。
归谁：应用自己的库。未实机验证。

**Readwise Reader**
数据：云端；Obsidian 只拿到只读导出副本。
动作：存进 Inbox → 读并划线 → 在 Readwise 主 app 的 Daily Review 回看几条。
归谁：没有「读完」，只有 Inbox/Later/Archive；阅读与复习是两个产品。

## 三个反复出现的好设计

1. **一条交错队列**：文章、摘录、卡片混排，用户不必挑——gpanakkal、Foliole。
2. **一个动作推进**：Mark reviewed／Next repetition／评分，下次由系统算，用户不填日期——全部五个。
3. **新摘录次日才出现**：当天摘的当天不再见——gpanakkal（+1 天）、bjsi（默认 tomorrow）。

## 三个看起来必要其实是负担的设计

1. **优先级与间隔参数外露**：bjsi 要选 10–50 和 A-Factor/Simple，gpanakkal 要选 1–5 并解释「降优先级只是放慢增长」；用户调不动也不敢调。
2. **卡片与挖空全套**：FSRS 四档评分、cloze 语法、自评标准决定了 UI 与数据结构，却和「今天读什么」无关。
3. **状态藏进私有格式**：bjsi 表格手改即坏，gpanakkal 把正文搬进插件目录（删插件即成孤儿），Readwise 只有单向导出。

## 对我们意味着什么

1. 照搬**一条队列加一个动作**：`wh next` 只给「了结／推迟／切片」。
2. 照搬**新切片次日到期**：创建当天不进队列。
3. 砍掉**优先级与 A-Factor 的暴露**：默认 2.0、继承父级，CLI 不给调参入口。
4. 状态留在**流水**：不搬正文，不做 SQLite 加镜像的双写。镜像必然漂移。
5. 不学 **SR 的行内注释**：只加一行 `wh:` 是对的，正文里不放状态。

来源：各仓库 README 与源码（bjsi/incremental-writing、gpanakkal/incremental-reading-obsidian、st3v3nmw/obsidian-spaced-repetition、campfirium/foliole）、readwise.io/read；抓取 2026-11-29。
