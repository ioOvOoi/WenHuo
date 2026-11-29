# 渐进阅读的原则（调研存档）

> 来源：supermemo.guru 与 SuperMemo 官方帮助。抓取日期 2026-11-29。
> 本文只记录原则与出处，不记录我们的实现选择。实现选择见 `docs/adr/`。

## 一句话

把网上的文章变成终身记忆的一条**漏斗**：

```
文章 → 摘录 → 挖空 → 主动回忆 → 应用
```

原文：「a _funnel of knowledge_, where information from the web is converted into a personalized _selection of material_, distilled into key highlights (extracts), transformed into active knowledge through cloze deletion, stabilized in memory, and ultimately applied creatively in problem-solving.」
—— https://supermemo.guru/wiki/Incremental_reading

## 两个基本类型：Topic 与 Item

这是渐进阅读的骨架，不是可选项。

**Topic（主题）**——你想学的文章、文章的一部分、一句话、一张图、一段视频。
「topics do not test knowledge. They are intended for passive reading, watching, listening, etc. Short topics are used to generate cloze deletions.」
—— https://supermemo.guru/wiki/Topic

**Item（条目）**——你要记住的一块知识，通常是一问一答或一个挖空。
「Items are subject to active recall while topics are the prime source of new items.」
—— https://supermemo.guru/wiki/Item

**关键点**：Topic 转成 Item 之后，SuperMemo 的用法是把它 dismiss 或 done。也就是说，**同一份材料先当 topic 读，读完变 item 背，然后 topic 退场**。这不是两种材料，是一份材料的两段生命。

> 「Once they are converted to items, they are often dismissed or done. Both Done or Dismiss must be executed by the user (i.e. they are not automatic).」
> —— https://supermemo.guru/wiki/Topic

## 五个基本技能

出自 https://super-memory.com/archive/help15/read.htm

1. **导入文章**——新文章成为一个 topic，默认间隔可选（高优先级 1 天，低优先级 30 天）。
2. **读，并不断拆分**——读到有意思的段落就抽成摘录。
3. **摘录转成问答/挖空**——被动复习在间隔超过 200–300 天后必然失效，所以迟早要转主动回忆。
4. **复习**——保证回忆率。
5. **处理必然的信息过载**——靠优先级，不靠意志力。

## 七条被反复强调的机制

**1. 摘录是独立的小文章，走同一套阅读算法。**
「Each extracted paragraph or section becomes a new element that will be subject to the same reading algorithm as discussed above.」
—— 同上

**2. 打断阅读是常态，不是例外。**
「In incremental reading, interrupted reading is a rule, not an exception!」
所以必须有阅读点：下次回来从断点继续。

**3. 优先级继承。**
「The priority of extracts is determined by the priority of articles. The priority of questions and answers produced from individual sentences is determined by their parenting extracts.」
—— 同上
优先级 0% 最高，100% 最低。

**4. Topic 的间隔作用是稀释，不是记忆。**
「in topics, the main function of A-Factors is to determine the speed at which the material is getting diluted in incremental reading.」
—— https://www.supermemopedia.com/wiki/How_to_choose_A-Factors%3F

**5. 摘录必须自带上下文。**
摘录离开原文后常常读不懂（「He」指谁？）。SuperMemo 的做法是给整篇文章设一个 Reference Title，所有摘录自动在底部带上它。
—— https://super-memory.com/archive/help15/read.htm（Skill 3）

**6. 读懂了才挖空，挖空了就把主题了结。**
挖空是「从被动复习切到主动回忆」的那一刻，不是读完之前。

**7. 了结与删除是用户的动作，不自动。**
「Done will delete a childless article.」
—— 同上

## 对我们的直接含义

| 原则 | 我们现在的状态 |
|---|---|
| 漏斗四步 | 有：根文 → 切片 → 挖空 → 复习 |
| topic / item 两段生命 | **合并成一个排程单元**，需确认是否可接受 |
| 摘录各自独立排程 | 有 |
| 阅读点 | 尚未落地 |
| 优先级继承 | **缺失**，子条目不会继承父的优先级 |
| 摘录带上下文 | 有：引用块 + 末尾来源链接 |
| 挖空后原主题退场 | **缺失**，挖空后这篇笔记同时是 topic 和 item |
| 了结不自动 | 待定 |

## 没抓到的东西

- `help.supermemo.org` 直接抓取返回 403，内容只能通过搜索引擎摘录获得。
- `Twenty_rules_of_formulating_knowledge` 在 supermemo.guru 上 404。旧地址是 `super-memory.com/articles/20rules.htm`，未抓。
