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

| 命令                   | 做什么                                     | 写入                   |
| ---------------------- | ------------------------------------------ | ---------------------- |
| `wh`                   | 看今日队列                                 | 投影不一致才写回       |
| `wh queue [--limit N]` | 同上，可截断                               | 投影不一致才写回       |
| `wh next`              | 下一条。文章记一轮阅读；到期卡片先遮住答案 | 一条 read，或一条 show |
| `wh cut`               | 切刚读那篇的 `==高亮==`                    | 新文件 + 一条 extract  |
| `wh later [天数]`      | 把刚读那篇推后，默认 1 天                  | 一条 postpone          |
| `wh done`              | 了结刚读那篇                               | 一条 retire            |
| `wh doctor`            | 体检：重复 id、缺父、坏行                  | 投影不一致才写回       |

顺序是固定的：`wh` → `wh next` → `wh cut` → `wh done`（或 `wh later`）。

挖空：人在正文里写好 `{{c1::答案}}` 之后，**一个动作**把它收成卡片。`wh card` 就是这个动作。`wh later`、`wh done` 结束这一轮时也会收当前这篇里还没有的空；`wh cut` 会收新切片里已经写好的空。身份仍是流水里的 `card` 事件，不要因为正文里有标记就自己当它是卡片。

收成之后，到期卡片排在 `wh` / `wh next` 的最前面。题面先遮住答案，`wh flip` 揭开，`wh grade again|hard|good|easy` 打分。没翻牌不能评分。`wh review` 仍可单独抽一张。阅读时人读输出也会把空遮住，`--json` 的 read / next 仍不带正文。

`wh cut` / `wh later` / `wh done` 的作用对象是**今天最后读的那篇**，不是队列第一条。先读、再切、再了结，不要跳步。

遮挡、线、分诊也不走模型。阅读、翻牌、评分仍然只调 `wh`。

| 命令                                               | 做什么                                                   |
| -------------------------------------------------- | -------------------------------------------------------- |
| `wh box <图片> <cN> <x> <y> <w> <h>`               | 在图片旁边的 json 里记一块框。四个数是 0 到 100 的百分比 |
| `wh occlude <图片>`                                | 按框收成卡片。题面没有坐标。调度与挖空相同               |
| `wh scan`                                          | 列出有图没 json、有遮挡 json 没图                        |
| `wh strand <名字> [--quota N] [笔记]`              | 一条线每天最多 N 篇，缺省 1。一篇文章或切片至多一条线    |
| `wh strand --off <笔记>`                           | 移出线                                                   |
| `wh triage <now\|today\|week\|later\|drop> <笔记>` | 现在读 / 今天读 / 本周读 / 稍后 / 丢弃。不改正文         |

`wh-due` 和 `wh-priority` 是流水的投影。不要手改后指望它说了算，下次 `wh` 会按流水盖回去并在 stderr 警告。不要把 `stability`、`difficulty`、`reps` 写进 frontmatter。阅读点仍是正文里的 `<!-- wh-point -->`。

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
- 批量推迟也是这样。`wh auto-postpone`、`wh mercy --days N`，以及带 `--path`、`--below`、`--strand`、`--tier`、`--due`、`--leech` 任一选项的 `wh later`，默认只列出将要推迟的路径，不写流水。人读输出末尾是「加 --yes 才写入。」`--json` 的 `written` 为 false，`dryRun` 为 true。加 `--yes` 才追加 postpone。`--dry-run` 与默认一样，只列出，不要和 `--yes` 一起用。单篇 `wh later [天数]` 没有这些选项时仍直接写，不需要 `--yes`。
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
    "card": 20,
    "total": 60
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
    "slice": 0,
    "card": 0
  }
}
```

`entries` 就是 `QueueEntry`：`id` / `path` / `category`（`article`、`slice` 或 `card`）/ `priority` / `due`（文章和切片的 `null` 表示立刻可读，卡片的 `null` 表示新卡）。`deferred` 还有 `card`。到期卡片排在前面。`quota` 默认文章 10、切片 30、卡片 20、总量 60。

`--limit N` 只截 `entries` 数组，**不会**把截掉的算进 `deferred`（实测 `--limit 1` 时 `deferred` 仍是 `0`）。想看真实剩余量就不加 `--limit`。

其余命令的键（每条都对得上 `cli/contract.ts` 的表）：

| 命令               | 键                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| `init`             | `root` `created`                                                                                         |
| `read` / `next`    | `id` `path` `day` `reps` `due` `intervalDays`                                                            |
| `cut` / `extract`  | `parent` `created` `cards` `skipped` `dryRun`                                                            |
| `later`（单篇）    | `id` `path` `days` `due`                                                                                 |
| `later`（批量）    | `below` `days` `dryRun` `postponed` `skipped` `written`。带 `--path` 等选项时才是这套。默认 `written` 为 false |
| `auto-postpone`    | `below` `days` `dryRun` `postponed` `skipped` `written`。默认 `written` 为 false，`--yes` 才是 true       |
| `mercy`            | `days` `dryRun` `postponed` `skipped` `written`。默认 `written` 为 false，`--yes` 才是 true               |
| `point`            | `line` `path`                                                                                            |
| `priority`（单篇） | `id` `priority`                                                                                          |
| `priority`（目录） | `directory` `priority` `notes` `written`                                                                 |
| `done` / `retire`  | `id` `path` `retired` `children`                                                                         |
| `card`             | `parent` `created` `skipped`                                                                             |
| `review`           | `id` `path` `cloze` `due` `reps` `intervalDays` `prompt` `revealed` `leech`（`prompt` 是题面，没有答案） |
| `flip`             | `id` `path` `cloze` `answer` `revealed`                                                                  |
| `grade`            | `id` `path` `grade` `due` `intervalDays` `reps` `elapsed` `leech`                                        |
| `doctor`           | `root` `notes` `unclaimed` `articles` `slices` `cards` `leeches` `findings`                              |
| `box`              | `image` `cloze` `path`                                                                                   |
| `occlude`          | `image` `parent` `created` `skipped` `preview`                                                           |
| `scan`             | `missingJson` `missingImage` `invalid`                                                                   |
| `strand`           | `name` `quota` `id` `path`（只声明配额时 `id` 与 `path` 为 null；`--off` 时 `name` 与 `quota` 为 null）  |
| `triage`           | `id` `path` `tier` `from` `held` `retired`                                                               |

读一轮的真实输出：

```json
{
  "id": "025cfabd",
  "path": "计算机组成/突发传输.md",
  "day": "2026-12-02",
  "reps": 1,
  "due": "2026-12-07",
  "intervalDays": 5
}
```

`reps` 是轮数。`intervalDays` 是 FSRS-7 在这一轮 **good** 下算出的间隔，`due` 是下次到期日。阅读没有 again/hard/good/easy，流水里这条 `read` 的 `grade` 固定是 `good`（ADR 0044）。第一次读 elapsed 为 0。同一天再读一次会再记一条 `read`。卡片的四档评分只走 `wh grade`，写在 revlog。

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

## 阅读路径零 AI

`wh next`、`wh read`、`wh cut`、`wh flip`、`wh grade` 不调用模型，也不访问外网。核心里没有模型客户端。你在这些命令的执行过程中不要插入自己的生成结果去改队列或到期日。

## 阅读之外可以做的增强

下面这些发生在人还没按「下一条」的时候，或者人把一条命令跑完之后。你的建议用话说出来。要写进库，只跑 `wh`。

1. **建议摘录。** 人把笔记打开之后，指出哪一句值得切。人已经选中原文时，可以 `wh mark <笔记> --text <那段原文>`，命令会包上 `==` 再摘录。不要自己编一句正文里没有的话去 mark。人还没选的，请人自己打上 `==高亮==`，再跑 `wh cut`。
2. **建议挖空措辞。** 按「一句只考一个点」给出 `{{c1::答案}}` 的写法，请人写进正文。写好后跑 `wh card`（不带路径就是刚读的那篇，或带上当前文件）。然后告诉他：下次 `wh next` 会先遮住答案，`wh flip` 之后才能 `wh grade`。
3. **建议优先级。** 看过 `wh queue --json` 之后，用 `wh priority <笔记> <0-100>` 调整。0 最优先。目录形式先不加 `--yes`，把将要改的篇目念给人听。
4. **处理顽固卡。** `wh grade` 的 `leech` 为 true，或 `wh doctor` 的人读输出列出了顽固卡。核心只标记，不自动改写，也没有拆小命令。改写由你来做。按这四步，每步都是 `wh` 或人写的标记：
   - 请人在来源里把这一块拆成更短的 `==高亮==`，并写上更小的挖空。
   - `wh cut` 切出新切片（切片里的挖空会在同一次收成卡片）。
   - 若挖空写在已经切好的切片上，再跑一次 `wh card`。
   - `wh retire <旧卡片路径>` 了结旧卡。不要删文件。

## 不要做什么

- **不手改 frontmatter。** `wh` / `wh-due` / `wh-priority` 是流水的投影（ADR 0036），以流水为准。`wh queue` 和 `wh doctor` 会把和流水不一致的到期日、优先级写回去。刚执行的那条命令自己写过的，不叫冲突。
- **不手写流水。** `.WenHuo/readlog.ndjson` 只追加，时间必须递增。手写会报「事件时间倒退」并锁死后续命令。
- **不自己算队列。** 队列是派生结果，配额、到期日、优先级都由 `wh queue` 现算。不要读 `readlog.ndjson` 自己推。
- **不在阅读与背卡路径里调模型。** 阅读、切片、了结这条链零 AI、零外网（SPEC 硬规则 1）。队列与正文都不经模型；模型由调用方决定，不写进库里。
- **不手改正文。** 阅读点是 `wh point` 写的那行 `<!-- wh-point -->`。`==高亮==` 由人打，或由 `wh mark` 按正文里已有的选区包上。不要编造选区。`{{cN::}}` 由人写，CLI 不改挖空。
- **这些不做成核心命令。** 本地音视频断点、日末再练、沿链接复习、把网页导入成笔记、局域网手机页、顽固卡自动改写。需要时在对话里判断，再用已有的 `wh` 和 Markdown 写入。阅读、切片、翻牌、评分不调用模型，也不访问外网。
- **不把有挖空标记的笔记当成卡片。** 身份来自 `card` 事件。要收成卡片就跑 `wh card`（或让 `wh later` / `wh done` / `wh cut` 去写），不要自己扫正文做队列。
- **评分前先翻牌。** `wh grade` 在出示题面之后、`wh flip` 之前会失败。这是故意的。
- **不在阅读和评分的命令里调用模型。** 建议摘录、挖空、优先级、拆顽固卡，都在命令之外说完，再只用 `wh` 写入。
- **不在仓库根或真实 vault 上跑写命令。** 验收用 `--root <临时目录>`，跑完删掉。

## 相关文档

- `SPEC.md`：硬规则、命令面、排程公式
- `GLOSSARY.md`：术语，命名以它为准
- `docs/adr/`：每个取舍的理由（0027 不调模型、0032 日常动词不带路径、0034 新切片次日入队、0036 状态字段是投影、0042 阅读点是注释）
