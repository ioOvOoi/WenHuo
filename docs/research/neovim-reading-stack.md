# Neovim 阅读栈调研

2026-11-29。在 Neovim 读 Markdown 原文件、驱动外部 `wh` CLI，不自研渲染器。

## 结论先行

- 只装 `markview.nvim`：主流里唯一在 buffer 内原生渲染 `$...$`/`$$...$$`，表格、callout、`==高亮==` 齐全。
- 不装 `image.nvim`、不装 `md-render.nvim`；需跳转再装 `obsidian.nvim` 并关掉其 frontmatter 写入。
- 读写全交 `wh`：`jobstart` 异步取 stdout 写 scratch buffer，nvim 只渲染加绑键。

## 候选对比

| 插件 | 渲染位置 | 表格 | 图片 | 公式 | 维护状态 | 代价 |
|---|---|---|---|---|---|---|
| markview.nvim | 原 buffer（extmark+conceal，可边编辑边预览） | 有，边框对齐 | 只识别为图片链接，无位图 | 原生渲染，命令压成单行 | 活跃：2026-11 pushed，v29.0.0，3.7k★ | 光标移动即重算，大文件要限渲染模式 |
| render-markdown.nvim | 原 buffer（extmark+conceal） | 有，可多行单元格 | 只出图标+路径 | 交外部 `utftex` 转纯文本 | 活跃：2026-11 pushed，v8.14.0，5.3k★ | 需 treesitter+`pylatexenc`；与 markview 互斥 |
| md-render.nvim | 浮窗/tab/split/pager，不改 buffer | 有，`<CR>` 折叠 | PNG/GIF/MP4 走 Kitty 协议 | 不渲染 LaTeX | v3.15.0（2026-11-26），243★ | 需 Neovim 0.12；仅 macOS/Linux |

前两者都改写同一 buffer 的显示，官方生态文档写明并用会互相打架，只能二选一。md-render 走独立浮窗可共存，但 0.12 且无 Windows，对本机无意义。

`obsidian.nvim` 把 vault 当「一个目录 + 其中的 md」，只读 frontmatter 的 `id`/`aliases`/`tags`，**不要求 Obsidian 运行**，可单独用。它 frontmatter 默认 `enabled = true`，新建笔记会写这三键——要保住 `wh:` 行就设 `enabled = false`。它的价值只有 wikilink、backlink、按 alias 跳转。

## 在 nvim 里调用 CLI

用 `jobstart` 异步，不用 `:!` 或 `vim.fn.system()`（都阻塞到进程退出）。写 buffer 用 `nvim_buf_set_lines`，不要 `:r !wh`（同样同步且污染文件）。

```lua
-- ~/.config/nvim/lua/wh.lua
local M, buf = {}, nil

local function scratch()
  if buf and vim.api.nvim_buf_is_valid(buf) then return buf end
  buf = vim.api.nvim_create_buf(false, true)  -- 不落盘
  vim.bo[buf].bufhidden = "hide"
  vim.bo[buf].filetype = "markdown"          -- 交给 markview 渲染
  return buf
end

-- 异步：输出整块写进 buffer，UI 不阻塞
function M.run(args, on_done)
  local b = scratch()
  vim.api.nvim_buf_set_lines(b, 0, -1, false, { "… wh " .. table.concat(args, " ") })
  local job = vim.fn.jobstart(vim.list_extend({ "wh" }, args), {
    cwd = vim.fn.getcwd(),
    stdout_buffered = true,  -- 攒成一次回调，比逐行快得多
    stderr_buffered = true,
    on_stdout = function(_, data)
      if not data then return end
      local lines = vim.split(table.concat(data, "\n"), "\n", { plain = true })
      vim.schedule(function()
        if vim.api.nvim_buf_is_valid(b) then
          vim.api.nvim_buf_set_lines(b, -1, -1, false, lines)
        end
      end)
    end,
    on_stderr = function(_, data)
      local msg = table.concat(data or {}, "\n")
      if msg ~= "" then
        vim.schedule(function() vim.notify(msg, vim.log.levels.ERROR) end)
      end
    end,
    on_exit = function(_, code)
      vim.schedule(function() if on_done then on_done(code) end end)
    end,
  })
  if job <= 0 then vim.notify("wh: 启动失败", vim.log.levels.ERROR) end
  return b
end

-- 浮窗只读，q 关闭
function M.float(b, title)
  local w = vim.api.nvim_open_win(b, true, {
    relative = "editor",
    width = math.max(20, math.floor(vim.o.columns * 0.8)),
    height = math.max(5, math.floor(vim.o.lines * 0.7)),
    row = 2, col = 4, border = "rounded", title = title,
  })
  vim.wo[w].wrap = true
  vim.keymap.set("n", "q", function() vim.api.nvim_win_close(w, true) end,
    { buffer = b, desc = "close" })
end

-- 同步：只给毫秒级只读子命令（取一条 JSON 填状态行）
function M.sync(args)
  local out = vim.fn.systemlist(vim.list_extend({ "wh" }, args))
  if vim.v.shell_error ~= 0 then
    error("wh " .. table.concat(args, " ") .. " 失败:\n" .. table.concat(out, "\n"))
  end
  return out
end

vim.api.nvim_create_user_command("WhNext", function()
  M.float(M.run({ "next" }), "wh next")
end, { desc = "读下一篇" })
vim.api.nvim_create_user_command("WhQueue", function()
  M.float(M.run({ "queue" }), "wh queue")
end, { desc = "看队列" })
return M
```

`on_exit` 的 `code` 用来区分「空队列」与「真错误」，别只看 stdout。长任务改 `term = true` 开真终端 buffer。CLI 写完文件后 `:edit` 重读，不让 CLI 反向驱动 buffer。

## 现成案例

- `recall.nvim`：SM-2，标题即卡，调度写旁挂 `<deck>.flashcards.json`，浮窗/split 复习，键位 `1/2/3/4`+`<Space>`+`q`。
- `mnemonic.nvim`：FSRS，卡片属 topic，topic 有 active/archived 生命周期与每日限额——配额与了结可借。
- `nvim-flashcards`：FSRS 简化版，二值评分，SQLite 存历史。
- `obsidian-spaced-repetition.nvim`：与 Obsidian SR 插件注释格式互通。
- 共同点：状态一律在笔记外（旁挂文件/SQLite/注释），键位少，调度绝不进 buffer——与文火「流水为准、原文件只加 `wh:`」一致。

## 必须放弃的

1. **buffer 内联图片**。`image.nvim` 只有 Kitty/ueberzug/sixel 后端，分屏与滚动错位是老问题（74 open issue）；另两者分别为当链接、不支持 Windows。
2. **可点击挖空**。三者只能 conceal+高亮「看起来像」，无点击展开、无回写。出题必须由 CLI 做。
3. **二维公式排版**。`\frac`/`\sqrt`/矩阵都压成单行符号，要看排版只能外跳。

## 来源

- https://github.com/OXY2DEV/markview.nvim
- https://github.com/OXY2DEV/markview.nvim/issues/500
- https://github.com/MeanderingProgrammer/render-markdown.nvim
- https://github.com/MeanderingProgrammer/render-markdown.nvim/blob/main/doc/markdown-ecosystem.md
- https://github.com/delphinus/md-render.nvim
- https://github.com/3rd/image.nvim
- https://github.com/obsidian-nvim/obsidian.nvim/blob/main/lua/obsidian/config/default.lua
- https://neovim.io/doc/user/channel/
- https://github.com/Eckii24/recall.nvim
- https://github.com/Yeijon/mnemonic.nvim
- https://github.com/yo-reign/nvim-flashcards
