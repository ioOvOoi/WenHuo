# 阅读轮次按 FSRS-7 的 good 重放

- Status: accepted
- Supersedes: ADR 0008 的固定 A-Factor 2.0

主题（文章、切片）和卡片都用 FSRS-7。卡片仍由用户打 `again` / `hard` / `good` / `easy`。阅读没有这四档，不能假装用户评过。

## 一次阅读对应什么

一条 `read` 事件就是一次 FSRS 更新，评分固定为 **good**。

- 新写入的 `read` 带上 `grade: "good"` 和 `elapsed`（距上次阅读的天数，第一次为 0）。
- 旧流水没有这两个字段时，重放仍按 good，elapsed 用上次阅读日到这一天的间隔推出来。
- 重放按事件顺序逐条推进 stability、stabilityFast、difficulty，再算出间隔和到期日。记忆状态不进 frontmatter，删掉流水就能重算。

good 的意思是：这一轮读完了，按目标保持率 0.9 安排下次再见到它。它不是「我记得这篇文章」。`again` 是忘了，`hard` 是勉强，`easy` 是过于容易；阅读轮次没有这三种证据，所以不写它们。

间隔的用途仍是稀释：把还没处理完的材料摊开，给新材料留位置。变的是公式，从「间隔 × 2.0」换成 FSRS-7 在 good 下给出的间隔。不保留 A-Factor 作为默认排程，也不再提供一条平行的 2.0 公式。

## 推迟不评分

`postpone` 仍只改到期日（ADR 0033）。它不写 good，也不推进 FSRS 的三字段。用户说「今天先不读」，不是「我又读了一遍」。下次真正的 `read` 才用距上次阅读的天数做 elapsed。

## 卡片不变

卡片的评分仍在 `revlog.ndjson`。主题的 good 写在 `readlog.ndjson` 的 `read` 事件上，不混进 revlog。读过和背过是两种事件，重放时各走各的状态。

同一篇笔记不能既记阅读轮次又当卡片。卡片是另一篇笔记（ADR 0043）。
