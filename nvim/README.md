# 文火 · Neovim 键位层

在编辑器里走完渐进阅读的一天：看队列、读、切、记阅读点、推后、了结。**Lua 不写文件**，所有写入交给 `wh`（ADR 0040）。

## 依赖

| 需要                                                                                 | 用途                               | 必需 |
| ------------------------------------------------------------------------------------ | ---------------------------------- | ---- |
| Neovim ≥ 0.10                                                                        | `vim.system`、`nvim_open_win`      | 是   |
| `wh` 在 PATH 里                                                                      | 所有写入                           | 是   |
| [render-markdown.nvim](https://github.com/MeanderingProgrammer/render-markdown.nvim) | 把 `==高亮==` 渲成底色、表格与标题 | 否   |
| [image.nvim](https://github.com/3rd/image.nvim)                                      | 正文里的图片                       | 否   |

`wh` 装法（仓库根执行一次）：

```powershell
npm link
```

渲染类插件是可选的：没装也能读，只是没有底色。

## 装法

lazy.nvim，一行：

```lua
{
  dir = "A:/Workspace/WenHuo/nvim",
  name = "wenhuo",
  config = function()
    require("wh").setup()
  end,
}
```

`setup` 收两个可选参数：

```lua
require("wh").setup({
  cmd = "wh",                              -- wh 可执行文件，默认 "wh"
  root = "A:/Projects/NoteObsidian/3_渐进阅读/articles",  -- 不给就每次问 wh doctor
})
```

`root` 不给时，第一次执行命令会跑一次 `wh doctor --json`（零写入）拿库根，之后记住。

## 命令

| 命令           | 做什么                                                   |
| -------------- | -------------------------------------------------------- |
| `:WhQueue`     | 浮动窗列今日队列，`<CR>` 读那一条，`q` 关掉              |
| `:WhNext`      | 读队列第一条                                             |
| `:WhCut`       | 把当前文件的高亮切成切片；不在笔记里时切「今天刚读那篇」 |
| `:WhPoint`     | 把 `<!-- wh-point -->` 记在光标那一行之前                |
| `:WhLater [n]` | 推后 n 天，默认 1                                        |
| `:WhDone`      | 了结刚读那篇                                             |
| `:WhCard`      | 把当前文件里已经写好的 `{{cN::}}` 收成卡片               |
| `:WhReview`    | 复习一张到期卡片。题面在临时缓冲区里，答案不在           |
| `:WhFlip`      | 揭开刚读或刚复习的答案，放进临时缓冲区                   |
| `:WhGrade`     | 给刚揭开的卡片打分：`:WhGrade good`                      |
| `:WhOnward`    | 题面时翻牌；答案揭开后评 good 并读下一条；否则下一条     |
| `:WhSource`    | 从当前卡片或切片回到父笔记的那一行                       |
| `:WhDraw`      | 给当前图片在本机画框，写回旁边的 json                    |
| `:WhOcclude`   | 把当前图片的框收成遮挡卡                                 |
| `:WhScan`      | 检查有图没 json、有 json 没图                            |
| `:WhTriage`    | 分诊当前笔记：`:WhTriage today`                          |
| `:WhStrand`    | 把当前笔记放进一条线：`:WhStrand 长文`                   |
| `:WhExtract`   | 把可视选区包成 `==高亮==` 并摘录                         |
| `:WhStats`     | 今日到期、队列、完成、顽固                               |
| `:WhBrowse`    | 列出库里的笔记                                           |

`setup` 会挂上这组键。前缀是大写 `<Leader>W`，因为 AstroNvim 的 `<Leader>w` 是窗口组。

`<Leader>Wh` 不在这张表里。它留给用户自己的配置：普通模式和可视模式把当前词或选区包成 `==...==`。那条绑定写在插件 `setup` 之后，所以这里不能再占用 `<Leader>Wh`。评 hard 用 `<Leader>Ws`（生疏）。

| 键           | 命令             | 说明                                      |
| ------------ | ---------------- | ----------------------------------------- |
| `<Leader>Wq` | `:WhQueue`       | 今日队列                                  |
| `<Leader>Wn` | `:WhNext`        | 下一条                                    |
| `<Leader>Wc` | `:WhCut`         | 切高亮                                    |
| `<Leader>Wp` | `:WhPoint`       | 阅读点                                    |
| `<Leader>Wl` | `:WhLater`       | 推迟一天                                  |
| `<Leader>Wd` | `:WhDone`        | 了结                                      |
| `<Leader>Wk` | `:WhCard`        | 收成卡片                                  |
| `<Leader>Wf` | `:WhFlip`        | 翻牌                                      |
| `<Leader>Wa` | `:WhGrade again` | 忘记                                      |
| `<Leader>Ws` | `:WhGrade hard`  | 生疏。不占用 `<Leader>Wh`                 |
| `<Leader>Wg` | `:WhGrade good`  | 记得                                      |
| `<Leader>We` | `:WhGrade easy`  | 容易                                      |
| `<Leader>Wy` | `:WhOnward`      | 继续：翻牌，或评 good 后下一条            |
| `<Leader>Wj` | `:WhSource`      | 回到父笔记                                |
| `<Leader>Wb` | `:WhDraw`        | 给当前图片画框                            |
| `<Leader>Wo` | `:WhOcclude`     | 收成遮挡卡                                |
| `<Leader>Wz` | `:WhScan`        | 检查图和 json                             |
| `<Leader>Wu` | `:WhStats`       | 今日到期与完成                            |
| `<Leader>Wv` | `:WhBrowse`      | 列出笔记                                  |
| `<Leader>Wt` | `:WhTriage `     | 停在命令行，自己填档                      |
| `<Leader>Wm` | `:WhStrand `     | 停在命令行，自己填线的名字                |
| `<Leader>Wx` | `:WhExtract`     | 可视模式：选区直接摘录，原文留下高亮      |
| `<Leader>Wh` | （不绑定）       | 留给 `==当前词或选区==`。插件不设这个键。 |

打开笔记时，缓冲区里的 `{{cN::答案}}` 会被遮成 `[…]`，文字本身不改。围栏和行内代码里的不遮。翻牌与评分走上面的命令，不在文件里把答案删掉再写回来。

## 两处需要知道的行为

**缓冲区有未保存的改动时，命令会拒绝执行。** `wh` 直接写盘，编辑器里没保存的改动会被覆盖。先 `:w` 或撤销。

**`--at` 的行号按文件算，frontmatter 也算。** `:WhPoint` 传的就是 buffer 行号，所以两边对得上。落到 frontmatter 里会报错（`阅读点只能记在正文里`），不会把 `<!-- wh-point -->` 插到 `---` 中间。

**`wh cut` 不造高亮。** 它只把正文里已有的 `==这样==` 切成切片（ADR 0031）。一片也没切出来，说明这一段里没有高亮，不是命令坏了。可视模式 `<Leader>Wx` 会让 `wh mark` 把选区包成高亮再摘录，原文留着 `==`。

## 自检

不开界面验链路，一条命令：

```powershell
nvim --headless --clean "+luafile nvim/selftest.lua"
```

在仓库根执行。脚本自己造一片临时库（`$TMP` 下的随机目录）、自己写笔记、
自己跑 `wh init`，跑完删掉。连跑两次结果一样，不需要预先准备任何东西。

它跑 49 项检查：`queue` / `read` / `point --at` / `extract` / `later` / `done` 的 JSON
（`done` 要带回路径，`:WhDone` 的提示用这个路径）、行号落在 frontmatter 里会报错、
找不到笔记时报错、命令都注册了、键位是大写 `<Leader>W`、`<Leader>Wh` 不占用、
`<Leader>Ws` 评 hard、`<Leader>Wy` 继续、`<Leader>Wx` 选区摘录后原文留下高亮、
挖空遮住后能翻牌评分。**不碰真实 vault。**

要指定目录就跑：

```powershell
$env:WH_SELFTEST_ROOT = "$env:TEMP\wh-selftest"
nvim --headless --clean "+luafile nvim/selftest.lua"
```

这种情形下脚本只清目录里的 `.WenHuo/`、`甲文.md` 与 `甲文/`，再重建；
目录本身留着，不会删掉。不设 `WH_SELFTEST_ROOT` 时脚本删的只是自己造的那个目录。

## 文件

```
nvim/
├── lua/wh/init.lua   命令与流程
├── lua/wh/cli.lua    调 wh 的唯一入口
├── lua/wh/ui.lua     浮动窗队列
├── selftest.lua      无界面自检
└── README.md         这份
```

原型在 `prototype/neovim-preview` 分支，验证了 `vim.system` 与 `render-markdown` 两条链路，不进 `main`。
