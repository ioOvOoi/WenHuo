# 日志是正本，frontmatter 是投影

- Status: accepted
- Supersedes: ADR 0025 的「没有日志」部分

`.WenHuo/` 里两个只增不改的 ndjson：

```
.WenHuo/revlog.ndjson    卡片评分
.WenHuo/readlog.ndjson   阅读轮次、切片、阅读点、优先级变更、了结
```

## 一条规则，两边不重叠

按「谁产生的」分：

| 谁产生的 | 例子 | 谁是准 |
|---|---|---|
| 算法算出来的 | 到期日、间隔、stability、difficulty、复习次数、失忆次数 | **日志** |
| 人决定并写下的 | 优先级、了结、父笔记、阅读点 | **frontmatter** |

所以手改 frontmatter 里的 `due` 或 `stability` 会被下一次重算覆盖，手改 `priority` 或 `retired` 算数。`wh` 发现投影与日志不一致时，覆盖并提示一句，不静默改。

这样 `wh rebuild` 能从日志重算出全部算法状态：换 FSRS 版本、重训权重、修 bug 之后都能重来一次。

## 为什么不再回到纯 frontmatter

用户的判断：「不然以后怎么算算法」。

FSRS 换版本时状态字段不兼容，只能重放。没有日志，升级就只能拿当前 stability 硬接，精度掉一截。日志是唯一能重来的东西。

## 仍然没有的东西

- 没有扫描缓存（每次现扫）
- 没有配置 JSON（配置是库根一篇笔记）
- 没有登记表（库里每篇笔记都是条目）

## 库根

`wh` 从当前目录向上找 `.WenHuo/`。找不到就报错，提示先 `wh init`。

同一份库不要同时用 Windows 与 WSL 两个进程写——日志是 append-only，但仍会撞在同一个文件上。
