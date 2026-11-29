# 主阅读器是 Neovim，文火核心只管队列与账本

- Status: accepted
- Supersedes: ADR 0035（终端呈现只做三件事）的「谁主谁次」部分——0035 已被 0038 取代，这一份只补定位

`wh` 不承担阅读界面。用户的主阅读器是 **Neovim**（LazyVim，已装 `render-markdown.nvim`），`wh read` / `wh next` 在终端里直接打正文属**应急通道**，不是日常入口。

文火自己产的 Neovim 插件只做三件事：**模式、键位、把 `wh --json` 的结果放进缓冲区或浮动窗**。渲染交给 `render-markdown.nvim`，图片交给 `image.nvim`，公式交给 Neovim 自己或图片，Lua 里一行领域逻辑都不写。

## 理由

用户已经在用 LazyVim，装的是 `render-markdown.nvim`（实测能把 `==高亮==` 渲成底色，`sort` 与原型的自检都验过）。让文火再造一个 Markdown 渲染器，等于维护第二个排版引擎，而这个引擎的每一处 bug 都会与编辑器争同一个缓冲区。

原型（`prototype/neovim-preview`，commit `a34f999`）已经证明这条链路成立：`vim.system({ node, "cli/main.ts", ...args, "--json" }):wait()` 拿到结构化结果，`vim.cmd.edit` 打开文件，`RenderMarkdown enable` 负责显示，所有写入仍回 `wh`。

图片这条路同理：`image.nvim` 是 Kitty 图形协议的成熟实现，支持 Kitty / WezTerm / Ghostty，也能穿过 tmux。自己发 `\x1b_G` 序列意味着要处理分块、放置、裁剪、滚动跟随、终端能力协商——那是 `image.nvim` 已经解决的问题。

## 三条边界

1. **nvim 插件不写文件。** 所有写入走 `wh`（`--json` 读结果），Lua 不碰 Markdown、不碰流水、不算队列。
2. **终端不是第二等公民。** `wh read` 仍把正文打出来，并按 ADR 0038 的降级表处理图片与公式。没有 Neovim 的人也能用。
3. **不 fork 任何终端 Markdown 阅读器。** 考虑过的路：fork `glow`、给 `mdcat` 打补丁、自己写分页器。全部否决——它们都要接管整个屏幕，与 nvim 争同一个位置，且无法参与「切片要高亮、切片要入队」这套交互。

## 代价

- 阶段 2 需要用户装 `image.nvim`。这是一个新依赖，且需要终端支持 Kitty 协议；不支持时它会自己降级，但我们没法保证显示效果。
- Neovim 0.12.3（本机版本）**没有**原生 image API（`vim.api.nvim__image` 为 nil，实测），所以 `render-markdown.nvim` 目前不能自己画图。将来 Neovim 稳定版带上这个 API，`image.nvim` 可能变成可选——到那时再评估，现在不预留代码。
- 「一屏一个元素、按一个键推进」这种 SuperMemo 式交互，在 nvim 里要靠插件模拟；纯终端版本反而更接近。这条差异要写进阶段 2 的票，不能假装两边一样。
- 主阅读器在 nvim，意味着「我就是一个 CLI，可以给任何人用」这句只对**排队与记账**成立，对**阅读体验**不成立。
