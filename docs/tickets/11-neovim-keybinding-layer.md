# 11 Neovim 键位层

- 阻塞于：10
- 依据：ADR 0040；原型 `prototype/neovim-preview`（commit `a34f999`）
- 验收：在 nvim 里 `:WhNext` 打开下一篇、`:WhCut` 切当前文件的高亮、`:WhPoint` 记阅读点、`:WhDone` 了结，全程不离开编辑器

## 现状

原型验证过链路，但没落成插件目录：

- `vim.system({ node, "cli/main.ts", ...args, "--json" }):wait()` 能跑通，`--json` 能解析
- `render-markdown.nvim` 能把 `==高亮==` 渲成底色（3 个 extmark：两个 conceal 吃 `==`，一个上色）
- 自检 5/5

原型在 `prototype/neovim-preview` 分支，5 个文件 314 行，**不合并进 main**（按 prototype 规则）。

## 要改成什么

新建 `nvim/` 目录，一个最小插件：

```
nvim/
  lua/wenhuo/init.lua      命令与状态
  lua/wenhuo/wh.lua        调 CLI、解析 --json、错误提示
  plugin/wenhuo.lua        注册 :Wh* 命令
  README.md                怎么装（lazy.nvim 一行 spec）
```

命令：`:WhQueue`（浮动窗列队）、`:WhNext`、`:WhCut`、`:WhPoint`、`:WhDone`、`:WhLater [n]`。

## 三条硬约束

1. **Lua 不写文件。** 所有写入走 `wh`，Lua 只读 `--json` 与打开文件。
2. **不实现渲染。** 排版交 `render-markdown.nvim`，图片交 `image.nvim`（用户需自行安装，README 写明）。
3. **`vim.system` 而非 `jobstart` 或 `:!`。** 同步等待更短、错误更好处理，原型已验。

## 边界

只新建 `nvim/`。不动 `core/`、`cli/`。若发现 CLI 缺字段，开新票，不在 Lua 里补算。

图片不在这张票里（`image.nvim` 是用户侧安装，我们不接管）。
