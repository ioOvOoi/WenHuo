# 主题的排程与稀释

> 只谈 topic（读），不谈 item（背）。抓取日期 2026-11-29。

## 事实

- Topic 的下一间隔 = 当前间隔 × A-Factor；只有 topic / concept / task 能由用户改 A-Factor，item 的由算法按评分定。[Element parameters](https://help18.supermemo.org/element-parameters-57.html)
- Topic 的 A-Factor 下界 1.01，官方未写上界；常用值 1.01（重要）、1.1（长文）、1.5+（低优先）、1.8（短摘录）。官方未给统一默认值：导入时按文本长度定，用户可改。Item 是 1.2–6.9。[Element parameters](https://help18.supermemo.org/element-parameters-57.html)、[Element data](https://help18.supermemo.org/element-data-111.html)、[Incremental reading 2000](https://super-memory.com/archive/help2000/read.htm)
- 官方：“in topics, the main function of A-Factors is to determine the speed at which the material is getting diluted in incremental reading”；有优先级队列后，A-Factor 最好别管。它不表示记忆强度。[How to choose A-Factors](https://www.supermemopedia.com/wiki/How_to_choose_A-Factors%3F)
- 稀释 = 未处理文章的间隔增长，让当天队列变短（官方：Intervals do increase in unprocessed articles to dilute the process.）。显式 Dilute 与 Postpone 同机制，但作用于子集内所有元素（含未到期）。[Postpone](https://help18.supermemo.org/postpone-6.html)、[How does IR interact](https://www.supermemo.guru/wiki/How_does_incremental_reading_interact_with_spaced_repetition%3F)
- Postpone：间隔 × delay factor（默认 1.1），至少 +1 天，可设上下限与跳过条件。A-Factor below 是 topic 的跳过阈值；重要文章设 1.01，阈值高于它即可在 Postpone 时过滤。官方原文：“Set A-Factor of most important articles to a very low value (e.g. 1.01). This way you will be able to filter them out at Postpone and make sure they never get rescheduled.” [Postpone](https://help18.supermemo.org/postpone-6.html)
- Topic 的间隔默认单调增，不会自动变短；缩短可手动改下次复习日期（Ctrl+J，必要时先 Esc 关闭当前复习），或在 Element data 里改间隔值。原版没有 topic 专用上限，全局最长间隔接近 100 年；2.0 下第 16 轮即 89.7 年。[Incremental reading 2000](https://super-memory.com/archive/help2000/read.htm)、[Limits](https://pleasurable-learning.com/view/Limits_of_SuperMemo)
- SM-2 只定义 item：I(1)=1，I(2)=6，I(n)=I(n−1)·EF，小数向上取整；EF'=EF+(0.1−(5−q)(0.08+(5−q)·0.02))，初值 2.5、下限 1.3；q 0–5（5 完美、4 犹豫、3 困难、2 错但似易、1 错但记得、0 全忘），q<3 重置。它没有 topic。[SM-2](https://super-memory.com/english/ol/sm2.htm)
- 原版说两套算法 analogous but not identical；topic 用 ×A-Factor，item 用 SM 评分算法，不共用同一间隔公式。topic 那套 much simpler and entirely under your control。[Incremental reading 2000](https://super-memory.com/archive/help2000/read.htm)
- SuperMemo 说 topic 没有记忆算法。[SM Algorithm for topics](https://www.supermemopedia.com/wiki/SM_Algorithm_for_topics_%3F)
- FSRS-6：21 权重、单一幂曲线、同日更新；FSRS-7：34 权重、双稳定度、两条幂曲线（7 的曲线 11 参数）、分数天。两者只用间隔与评分。[ts-fsrs 6](https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-6)、[ts-fsrs 7](https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-7)
- 作者（u/LMSherlock）说 FSRS doesn't support Incremental Reading；FSRS 需要每次复习的评分，只读没有评分，故不适用。[Anki FAQ](https://docs.ankiweb.net/faqs/frequently-asked-questions-about-fsrs)、[r/Anki](https://www.reddit.com/r/Anki/comments/1rh7hgs/current_status_of_incremental_reading_in_anki/)
- Cepeda 2006：言语回忆 spaced 47.3% vs massed 36.7%。未找到阅读材料的专门元分析；说明文重读可无益甚至有害；Greving 2018 的 191 名七年级生无收益。[Cepeda 2006](https://doi.org/10.1037/0033-2909.132.3.354)、[Verkoeijen 2007](https://doi.org/10.1002/acp.1388)、[Greving 2018](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2018.02517/full)

## 间隔序列实算

公式：I(1)=1，I(n)=I(n−1)×2；第 n 轮的间隔为 2^(n−1) 天，累计 T(n)=2^n−1。

| 第 n 轮 | 间隔（天） | 累计天数 |
|---:|---:|---:|
| 1 | 1 | 1 |
| 2 | 2 | 3 |
| 3 | 4 | 7 |
| 4 | 8 | 15 |
| 5 | 16 | 31 |
| 6 | 32 | 63 |
| 7 | 64 | 127 |
| 8 | 128 | 255 |
| 9 | 256 | 511 |
| 10 | 512 | 1023 |
| 11 | 1024 | 2047 |
| 12 | 2048 | 4095 |

第 9 轮（第 511 天）之后设 512 天：间隔首次超过一年，但主题要到第 1023 天才再被读到。

不退休、按到期日，第 d 天到期数 = N·⌊log₂(d+1)⌋。N=10 时，一年后 80 次/天，十年后 110 次/天；加新读 10 篇即 90–120 次/天。A=1.5 时一年后复习约 120 次/天，A=1.1 约 380 次/天。每天总产能 10 次时，一年后可持续新增约 10/(1+8)≈1.1 篇/天。

## 可选公式与证据强度

| 公式 | 出处 | 证据 | 对 topic 是否成立 |
|---|---|---|---|
| 固定 A-Factor=2.0 | SM topic 定义 | 机制有原始定义；无对照实验 | 成立，公式是原版；2.0 是自选值，比 1.1–1.8 更快沉底 |
| 按文本长度 1.1–1.8 | SM 2000 帮助 | 作者经验，无量化验证 | 成立，官方启发式 |
| 按优先级 1.01 / 1.5+ | SM 18 帮助 | 官方推荐；与优先级队列配套 | 成立 |
| Postpone / Dilute ×1.1 | SM 18 帮助 | 官方默认；压负载，但整体拉长间隔 | 成立，是过载阀，不是排程公式 |
| SM-2（1、6、×EF；q 0–5） | Woźniak 1990 | item 长期使用；10,255 item、41 分钟/天为自报告 | 不成立，topic 无评分 |
| FSRS-6 / FSRS-7 | ts-fsrs | 大样本日志校准优于 SM-2；7 改双稳定度与曲线 | 不成立，作者明说不支持 IR |
| 固定间隔重读 | Cepeda 2006/2008；Verkoeijen 2007；Greving 2018；Latimier 2021 | 文本重读结果混合；间隔检索有效，扩张 vs 均匀 g=0.034 不显著 | 部分成立，只支持"要间隔"，不支持具体公式 |
| 优先级队列 + 稀释 | SM ABC / priority queue | 原版实际机制；无对照实验 | 成立，是产能机制，不是记忆机制 |

## 对我们意味着什么

1. **定位**：固定 2.0 可以保留，但写明它是稀释速度，不是记忆预测；不要用"提高记忆"做验收。
2. **负载**：不退休时，2.0 的到期数按 log 增长，不是常数。10 篇新读/天，一年后约 90 次/天，十年约 120 次/天；每日配额和了结是必需件。
3. **产能**：每天 10 次预算只够约 1 篇新读/天；要 10 篇/天，就得接受大量条目长期沉底或了结。
4. **参数**：2.0 比原版长文启发值 1.1–1.8 更快沉底；阶段 2 前先测沉底时间与了结率，不用回忆率。上限只压单篇频率，总量仍要靠了结或配额。

## 来源

- SuperMemo 18 Help：Element parameters、Postpone、Subset operations、Glossary: A-Factor、Element data、Advancing elements
- SuperMemo 2000：Incremental reading、FAQ: Incremental reading；SuperMemo 2: Algorithm
- SuperMemopedia：How to choose A-Factors?、ABC of incremental reading、SM Algorithm for topics
- Pleasurable Learning：Limits of SuperMemo
- ts-fsrs：FSRS-6、FSRS-7；Anki Manual：FSRS FAQ
- Cepeda et al. 2006（Psych. Bull.）、2008（Psych. Sci.）；Latimier et al. 2021（Educ. Psych. Rev.）；Verkoeijen et al. 2007（ACP）；Greving & Richter 2018（Front. Psych.）
