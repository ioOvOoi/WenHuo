---
name: wenhuo
description: 用户让你「读一点东西」「继续读」「看今天该读什么」「把那篇切了」「了结这篇」「挖空」「复习」「翻牌」「评分」时使用；也用于操作一本已 init 的文火库（`.WenHuo/`）或读取 `wh ... --json`。不用于改 Markdown 正文、手写流水、自己算队列，也不要用正文里有没有 {{cN::}} 去判断一篇是不是卡片。
---

# 文火（wenhuo）

文火把一本 Obsidian vault 变成一条今天的阅读队列。你**只调命令**，不碰文件。

领域词汇以 `GLOSSARY.md` 为准：文章（article）、切片（slice）、队列（queue）、阅读点（read point）、了结（retire）、推迟（postpone）。

## 库在哪

```powershell
wh init --root <目录>      # 只建 .WenHuo/ 与两个空流水
```

- 不给 `--root` 时，`wh` 从当前目录向上找 `.WenHuo/`。
- 每条命令都接受 `--root <目录>`，必须写在**子命令之后**：`wh queue --root X` 可以，`wh --root X` 不行。
- `wh` 已 `npm link` 过。坏掉时用 `node cli/main.ts <子命令>`，参数完全一样。

## 一天怎么过

| 命令                   | 做什么                       | 写入                  |
| ---------------------- | ---------------------------- | --------------------- |
| `wh`                   | 看今日队列                   | 零写入                |
| `wh queue [--limit N]` | 同上，可截断                 | 零写入                |
| `wh next`              | 读队列第一条，**不用打路径** | 一条 read             |
| `wh cut`               | 切刚读那篇的 `==高亮==`      | 新文件 + 一条 extract |
| `wh later [天数]`      | 把刚读那篇推后，默认 1 天    | 一条 postpone         |
| `wh done`              | 了结刚读那篇                 | 一条 retire           |
| `wh doctor`            | 体检：重复 id、缺父、坏行    | 零写入                |

顺序是固定的：`wh` → `wh next` → `wh cut` → `wh done`（或 `wh later`）。

挖空是另一条链，不替代上面这条：人在正文里写好 `{{c1::答案}}` 之后，`wh card` 收成卡片，`wh review` 看题面（答案不在输出里），`wh flip` 揭开，`wh grade again|hard|good|easy` 打分。没跑 `wh card` 之前，这篇仍是主题，`wh review` 不会因为正文里有标记就出题。阅读时人读输出会把空遮住，`--json` 的 read 仍不带正文。

`wh cut` / `wh later` / `wh done` 的作用对象是**今天最后读的那篇**，不是队列第一条。先读、再切、再了结，不要跳步。

## 指定某一篇

```powershell
wh read <笔记>                     # 记一轮阅读，打正文
wh point <笔记> [--at <行号>]      # 插一行 <!-- wh-point -->，下次从这行之后开始打
wh extract <笔记> [--one] [--dry-run]
wh priority <笔记|目录> <0-100> [--yes]
wh retire <笔记>
```

- 路径是库内相对路径，用 `/` 或 `\` 都行，`./` 前缀可省；只写文件名也行，但**同名会报错**，要求写全路径。
- `priority` 给目录时默认只报不写，加 `--yes` 才落盘。
- `extract` 有 `--one`（只切第一处）与 `--dry-run`（只报不写：不建切片、不记流水、也不认领。未认领时 JSON 的 `parent` 为 `null`）。
- `point` 不给 `--at` 就把阅读点放在**文件末尾**。之后 `wh read` 从它后面开始打，结果是空正文（实测：第 4 轮只打出标题，无正文）。所以要记位置就总是传 `--at`，传你读到的下文起始行。
- 阅读点每篇只有一行，再记一次就是**挪位置**，不会多出第二行。

**高亮由人打。** `wh cut` / `wh extract` 只切正文里已经存在的 `==这样==`。用户说「把这段切了」而正文没有高亮时，不要自己加 `==…==`，直接说「这段没有高亮，先标一下」，把原文位置告诉他。

## 怎么读 `--json`

字段名与 core 类型同名（`core/queue.ts` 的 `QueueEntry`、`core/types.ts` 的 `TopicState` / `Quota`、`core/journal.ts` 的事件字段），不另起名字。`--json` 写在子命令之后。

```powershell
wh queue --json
```

真实输出（`quota` 恒为默认值；`id: null` 表示这篇还没被认领，本次读它就会认领）：

```json
{
  "today": "2026-12-02",
  "quota": {
    "article": 10,
    "slice": 30,
    "total": 40
  },
  "entries": [
    {
      "id": null,
      "path": "计算机组成/渐进阅读.md",
      "category": "article",
      "priority": 50,
      "due": null
    },
    {
      "id": null,
      "path": "计算机组成/突发传输.md",
      "category": "article",
      "priority": 50,
      "due": null
    }
  ],
  "deferred": {
    "article": 0,
    "slice": 0
  }
}
```

`entries` 就是 `QueueEntry`：`id` / `path` / `category`（`article` 或 `slice`）/ `priority` / `due`（`null` 表示立刻可读）。`deferred` 是被配额挡在门外的条数，顺延不算欠账。

`--limit N` 只截 `entries` 数组，**不会**把截掉的算进 `deferred`（实测 `--limit 1` 时 `deferred` 仍是 `0`）。想看真实剩余量就不加 `--limit`。

其余命令的键（每条都对得上 `cli/contract.ts` 的表）：

| 命令               | 键                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------ |
| `init`             | `root` `created`                                                                                 |
| `read` / `next`    | `id` `path` `day` `reps` `due` `intervalDays`                                                    |
| `cut` / `extract`  | `parent` `created` `skipped` `dryRun`                                                            |
| `later`            | `id` `path` `days` `due`                                                                         |
| `point`            | `line` `path`                                                                                    |
| `priority`（单篇） | `id` `priority`                                                                                  |
| `priority`（目录） | `directory` `priority` `notes` `written`                                                         |
| `done` / `retire`  | `id` `path` `retired` `children`                                                                 |
| `card`             | `parent` `created` `skipped`                                                                     |
| `review`           | `id` `path` `cloze` `due` `reps` `intervalDays` `prompt` `revealed`（`prompt` 是题面，没有答案） |
| `flip`             | `id` `path` `cloze` `answer` `revealed`                                                          |
| `grade`            | `id` `path` `grade` `due` `intervalDays` `reps` `elapsed`                                        |
| `doctor`           | `root` `notes` `unclaimed` `articles` `slices` `cards` `findings`                                |

读一轮的真实输出：

```json
{
  "id": "025cfabd",
  "path": "计算机组成/突发传输.md",
  "day": "2026-12-02",
  "reps": 1,
  "due": "2026-12-04",
  "intervalDays": 2
}
```

`reps` 是轮数，`intervalDays` 是这次算出的间隔（A-Factor 固定 2.0），`due` 是下次到期日。同一天重复 `read` 也会推进排程（实测第 1、2、3 轮分别是 2、4、8 天）。

**`--json` 不带正文。** 要正文就不加 `--json`，读 stdout。

**带着 `--json` 求正文会吃一轮。** `wh read <笔记> --json` 照样记一条 read、推进排程，但 stdout 只有那几个字段，正文一个字也不打（实测）。想又看正文又拿状态，跑两次就会多记一轮。正确做法：不加 `--json` 看正文，要状态再跑 `wh queue --json`。

切片的真实输出（`created` 是库内相对路径，文件已写好）：

```json
{
  "parent": "025cfabd",
  "created": ["计算机组成/突发传输/切片-bebc628a.md"],
  "skipped": 0,
  "dryRun": false
}
```

`doctor` 发现问题时 `findings` 非空且**退出码为 1**，这是唯一一个「有输出也算失败」的命令：

```json
{
  "root": "C:\\Users\\Zhannan\\AppData\\Local\\Temp\\wh-skill5-2f67c9af",
  "notes": 2,
  "unclaimed": 0,
  "articles": 0,
  "slices": 0,
  "findings": [
    {
      "kind": "重复 id",
      "detail": "aaaaaaaa 出现在 a.md、b.md"
    }
  ]
}
```

## 失败怎么读

失败一律**退出码非零 + 一行 `错误：<原因>` 写到 stderr**，stdout 为空。例子都是实测：

```text
错误：库里找不到这篇笔记：计算机组成/不存在.md
错误：缺少参数：笔记路径
错误：今天还没读任何东西。先运行 wh next。
错误：今天没有该读的了。
错误：这篇正文里没有 ==高亮==。先在 Obsidian 里把要切的话高亮起来。
错误：有 2 篇同名笔记，请写完整路径：a/同名.md、b/同名.md
错误：阅读点只能记在正文里，frontmatter 那几行不算。
错误：行号取 1 到 9。
错误：优先级取 0 到 100 之间的整数。
错误：这里没有文火库。先运行 wh init。
```

「行号取 1 到 9」里的 9 是那篇的总行数（含 frontmatter），每篇不同。

不认识的命令会把 `不认识的命令：<名>` 加整段 HELP 写到 stderr，退出码 1。参数写错位置也走这条路（例如 `wh --root X` 报「不认识的命令：--root」）。

非 `CliError` 的内部失败前缀是 `意外错误：`，例如 `--root` 指向不存在的目录：

```text
意外错误：ENOENT: no such file or directory, scandir 'C:\Users\Zhannan\AppData\Local\Temp\no-such-dir-xyz'
```

处理方式：读 stderr 那一行，按提示修参数，不要重试同一命令。

两件容易误判的事：

- **退出码 0 也可能有 stderr。** `.WenHuo/*.ndjson` 有坏行时只打 `警告：readlog.ndjson:2 最后一行不完整，已截断到上一个完整记录`，命令照常成功（坏行原文进 `.ndjson.bad`）。警告不算失败。
- **`doctor` 是例外。** 它发现问题时退出码 1，但 `--json` 的 `findings` 告诉你具体是哪条；空 `findings` 才是零问题。

## 模型输出：第一批不需要

本版 CLI 不调模型，也没有 `append` / `synthesize` 这类把文本喂回来的命令（ADR 0027、0037）。`--json` 只出状态，正文由 `wh read` / `wh next` 打到 stdout。

所以第一批**不需要** stdin。你的判断只通过学习材料、不进入库；要写回库的东西只能是 `wh` 自己的命令产生的。将来接模型输出时会走 stdin，那时再更新本文件。

## 不要做什么

- **不手改 frontmatter。** `wh` / `wh-due` / `wh-priority` 是流水的投影（ADR 0036），以流水为准；手改只会与流水冲突。注意当前 CLI 只写 `wh:` 那一行，`wh-due` / `wh-priority` 的写回还没实现（SPEC 已定契约），所以手填的值既不会被校对也不会被采用，等于假数据。
- **不手写流水。** `.WenHuo/readlog.ndjson` 只追加，时间必须递增。手写会报「事件时间倒退」并锁死后续命令。
- **不自己算队列。** 队列是派生结果，配额、到期日、优先级都由 `wh queue` 现算。不要读 `readlog.ndjson` 自己推。
- **不在阅读与背卡路径里调模型。** 阅读、切片、了结这条链零 AI、零外网（SPEC 硬规则 1）。队列与正文都不经模型；模型由调用方决定，不写进库里。
- **不手改正文。** 唯一允许你动的是 `wh point` 写的那行 `<!-- wh-point -->`；`==高亮==` 与 `{{cN::}}` 由人打，CLI 从不改它们。
- **不把有挖空标记的笔记当成卡片。** 身份来自 `wh card` 写入的 `card` 事件。要复习就跑命令，不要自己扫正文做队列。
- **评分前先翻牌。** `wh grade` 在 `wh review` 之后、`wh flip` 之前会失败。这是故意的。
- **不在仓库根或真实 vault 上跑写命令。** 验收用 `--root <临时目录>`，跑完删掉。

## 相关文档

- `SPEC.md`：硬规则、命令面、排程公式
- `GLOSSARY.md`：术语，命名以它为准
- `docs/adr/`：每个取舍的理由（0027 不调模型、0032 日常动词不带路径、0034 新切片次日入队、0036 状态字段是投影、0042 阅读点是注释）
