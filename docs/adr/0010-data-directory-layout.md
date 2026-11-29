# 数据目录：一元素一个 Markdown，状态不进文件

- Status: superseded by ADR 0018

`.WenHuo` 目录保持点开头，其中的每个元素对应一个 Markdown 文件，按根文分目录：

```
.WenHuo/
  library.json          库级配置：每日配额、FSRS 版本、目录标记
  strands.json          线与交错顺序
  revlog.ndjson         卡片复习流水，只追加
  readlog.ndjson        阅读轮次与阅读点，只追加
  roots/<root-id>/
    root.md             根文：原文件路径、内容指纹、A-Factor
    slices/<slice-id>.md
    cards/<card-id>.md
  cache/                派生状态索引，可删可重建
```

排程状态（到期时间、FSRS 参数、每日已用配额）**不写入任何文件**，全部从两份日志重算。因此手改正文与结构不会破坏排程。

代价有三条，都接受：

- 数千个小文件。Obsidian 忽略点开头的目录，所以这些文件在侧栏里看不见，只能经 `wh` 或编辑器按路径打开。
- 每次取队列都要重算，规模大时需要缓存。
- 两份日志是唯一的不可再生数据。它们只追加，不重写；备份只需保住这两个文件与 `roots/` 下的 Markdown。
