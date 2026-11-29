# SuperMemo 与 Anki：一天怎么过

> 只记外部事实与出处，不记我们的实现选择。抓取 2026-11-29。

## 事实

- Learn 分三段：先做到期复习（outstanding），再学新材料，最后 final drill 重练低于 Good 的元素。https://www.super-memory.com/help/learn.htm
- 一屏一个元素，队列按优先级排；排序只把少量 topic 混进 item 之间。https://www.super-memory.com/help/learnmenu.htm
- 开学前 auto-postpone 把前几天未做的低优先级元素自动推后，不碰当天；auto-sort 按优先级排队。https://www.super-memory.com/help/read.htm
- 每天做多少由"今天到期 + 前几天没做完的高优先级"决定，不设配额；文档称少有用户能超过 200 个 item。https://www.super-memory.com/help/read.htm
- 处理完一个元素只按一次 Next repetition（或 Enter）；item 另需 Show answer 与评分，共三次按键。https://www.super-memory.com/help/learn.htm
- **Done**（Shift+Ctrl+Enter）结束文章阅读并删正文；有子元素就改提议 Dismiss，无子元素提议整体删除。https://www.super-memory.com/help/learnbar.htm
- **Dismiss**（Ctrl+D）把元素移出学习流程但留在库里，优先级被设为 100%，可用 Remember 召回。https://www.super-memory.com/help/g.htm
- **Forget** 把元素移出学习流程并放到 pending queue 末尾，等于从头再学。https://www.super-memory.com/help/elmenu.htm
- **Postpone** 把到期复习推到以后，间隔至少加一天，元素因此离开 outstanding；它不是欠账，而是抹掉"必须今天做"。https://www.super-memory.com/help/postpone.htm
- 优先级是 0–100 百分位，越小越靠前，可按位置或百分位改，也可直接看前后邻居。https://www.super-memory.com/help/learnbar.htm
- A-Factor 是间隔倍数：item 上反映难度（1.2 难到 6.9 易），topic 上是稀释速度，重要的给更小的值；item 的 A-Factor 用户不能改。https://supermemo.guru/wiki/A-Factor
- topic 转成 item 之后，原 topic 要用户自己 Dismiss 或 Done，从不自动。https://supermemo.guru/wiki/Topic
- Anki 限额是 new/day 与 maximum reviews/day，没用满不累积，隔天回到原值；review 限额满了当天不再给复习卡。https://docs.ankiweb.net/deck-options.html
- Anki 四个按钮 Again/Hard/Good/Easy 对应键 1/2/3/4，Space 与 Enter 都算 Good；官方建议 Good 占 80–95%，Again 占 5–20%。https://docs.ankiweb.net/studying.html
- Anki 的单位只有卡，**没有"读完一篇文章"这个概念**。https://docs.ankiweb.net/getting-started.html

## 两家的最简一天

**SuperMemo（读）**

```
打开 → Ctrl+L → 读一段 → Enter → 读下一段 → Enter → …（每段一次按键，选题材、抓段、调优先级都算可选）
       直到 "Nothing more to learn"
```

**SuperMemo（背）**

```
打开 → Ctrl+L → 看题 → Show answer → 按 4（Good）→ Enter → 下一题
```

**Anki**

```
打开 → 点卡组 → Study Now → Space 看答案 → Space（Good）→ 下一张 → … → 祝贺页
```

界面数：SuperMemo 2 个（主窗口、元素窗口）；Anki 3 个（卡组列表、概览、学习页）。每个元素的最少按键都是 1 次（topic）或 2–3 次（卡）。

## 对我们意味着什么

1. **照搬**单一入口与"一篇一屏"：`wh read` 之后每屏只出一个条目，用户按 Enter 就翻下一个，不做菜单导航。
2. **照搬** Postpone 的语义：推后等于改间隔，不记欠账；文火的"今天没读完"必须是顺延，不能变成逾期债。
3. **照搬** Done 与 Dismiss 的分离：Done 是内容处理完（含删正文），Dismiss 是退出队列但保留；文火的"了结"只等于 Dismiss，不绑删除。
4. **砍掉** Memorizing、Final drill、四档评分与 A-Factor 的难度含义，阶段 1 只留稀释倍数并固定 2.0。
5. **借 Anki 的限额，不借它的按钮**：配额按天重置不累积，但不引入 Again/Hard/Good/Easy 四选。
