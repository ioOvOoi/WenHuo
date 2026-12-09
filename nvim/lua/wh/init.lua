--- 文火的 Neovim 键位层。
---
--- 三条硬约束（#7）：
---   1. Lua 不写文件。所有写入走 `wh`，这里只读 `--json` 与打开文件。
---   2. 不实现渲染。排版交 render-markdown.nvim，图片交 image.nvim。
---   3. 用 vim.system，不用 jobstart，不用 :!。

local cli = require("wh.cli")
local cloze = require("wh.cloze")
local ui = require("wh.ui")

local M = {}

local state = { root = nil, last = nil }

local function notify(message, level)
  vim.notify("[wh] " .. message, level or vim.log.levels.INFO)
end

local function fail(err)
  notify(err, vim.log.levels.ERROR)
end

--- 库根。`wh doctor` 是零写入的，只有它会把 root 倒出来；问一次就记住。
local function root(callback)
  if state.root ~= nil then
    return callback(state.root, nil)
  end
  cli.call({ "doctor" }, function(data, err)
    if data == nil then return callback(nil, err) end
    state.root = (data.root or ""):gsub("\\", "/"):gsub("/+$", "")
    cli.configure({ root = state.root })
    callback(state.root, nil)
  end)
end

--- 库内相对路径，wh 只认这个。
local function relative(absolute)
  local normalized = absolute:gsub("\\", "/")
  local prefix = state.root .. "/"
  if normalized:sub(1, #prefix) == prefix then
    return normalized:sub(#prefix + 1)
  end
  return normalized
end

local function absolute(path)
  return state.root .. "/" .. path
end

--- 当前缓冲区有未保存的改动时，不调 wh：它写盘会覆盖编辑器里的内容。
local function guard_clean()
  if vim.bo.modified then
    fail("这个缓冲区有未保存的改动。先写盘或撤销，再动 wh。")
    return false
  end
  return true
end

--- 正文里阅读点在第几行。找不到就返回 nil，读起来跟没有阅读点一样。
local function read_point_line(path)
  local ok, lines = pcall(vim.fn.readfile, path)
  if not ok then return nil end
  for index, text in ipairs(lines) do
    if vim.trim(text) == "<!-- wh-point -->" then return index end
  end
  return nil
end

--- 打开一条笔记，光标落到阅读点那一行，再请 render-markdown 渲染。
local function open(path, line)
  vim.cmd.edit(vim.fn.fnameescape(absolute(path)))
  if line ~= nil and line > 0 and line <= vim.api.nvim_buf_line_count(0) then
    vim.api.nvim_win_set_cursor(0, { line, 0 })
    vim.cmd("normal! zz")
  end
  -- 渲染是可选的：没装 render-markdown 也能读，只是没有底色。
  pcall(vim.cmd, "RenderMarkdown enable")
  cloze.conceal()
  state.last = path
end

--- JSON null 解出来是 vim.NIL（userdata，真值），`or` 兜不住。
local function text(value)
  return type(value) == "string" and value or "—"
end

local function announce(data)
  notify(("%s 第 %d 轮，下次 %s"):format(
    data.path,
    data.reps or 0,
    text(data.due)
  ))
end

--- `:WhQueue`：浮动窗列队，回车读那一条。
function M.queue()
  root(function(_, err)
    if err ~= nil then return fail(err) end
    cli.call({ "queue" }, function(data, call_err)
      if data == nil then return fail(call_err) end
      ui.pick(data.entries or {}, function(entry)
        if entry.category == "card" then
          M.review(entry.path)
        else
          M.read(entry.path)
        end
      end)
    end)
  end)
end

--- `:WhNext`：读队列第一条。
function M.next()
  root(function(_, err)
    if err ~= nil then return fail(err) end
    cli.call({ "next" }, function(data, call_err)
      if data == nil then return fail(call_err) end
      open(data.path, read_point_line(absolute(data.path)))
      announce(data)
    end)
  end)
end

--- 读指定一篇：先让 wh 记一轮，再开缓冲区。
function M.read(path)
  root(function(_, err)
    if err ~= nil then return fail(err) end
    cli.call({ "read", path }, function(data, call_err)
      if data == nil then return fail(call_err) end
      open(data.path, read_point_line(absolute(data.path)))
      announce(data)
    end)
  end)
end

--- `:WhCut`：把当前文件的高亮切成切片。不在笔记里时，切「今天刚读那篇」。
function M.cut()
  if not guard_clean() then return end
  root(function(_, err)
    if err ~= nil then return fail(err) end
    local name = vim.api.nvim_buf_get_name(0)
    local args = { "cut" }
    if name ~= "" then
      args = { "extract", relative(name) }
    end
    cli.call(args, function(data, call_err)
      if data == nil then return fail(call_err) end
      local created = data.created or {}
      if #created == 0 then
        notify(
          "这一段没有 ==高亮==，一片也没切。先自己在正文里加上高亮。",
          vim.log.levels.WARN
        )
        return
      end
      notify(("切了 %d 片：%s"):format(#created, table.concat(created, "、")))
    end)
  end)
end

--- `:WhPoint`：把阅读点记在光标那一行之前。
function M.point()
  if not guard_clean() then return end
  local name = vim.api.nvim_buf_get_name(0)
  if name == "" then return fail("先打开一篇笔记。") end
  local line = vim.api.nvim_win_get_cursor(0)[1]
  root(function(_, err)
    if err ~= nil then return fail(err) end
    cli.call({ "point", relative(name), "--at", tostring(line) }, function(
      data,
      call_err
    )
      if data == nil then return fail(call_err) end
      -- wh 改了盘上的文件；重读缓冲区，光标跟到标记那一行。
      vim.cmd("edit!")
      if data.line ~= nil then
        vim.api.nvim_win_set_cursor(0, { data.line, 0 })
        vim.cmd("normal! zz")
      end
      notify(("阅读点在第 %d 行"):format(data.line or line))
    end)
  end)
end

--- `:WhLater [n]`：推后 n 天，默认 1。
function M.later(days)
  if not guard_clean() then return end
  root(function(_, err)
    if err ~= nil then return fail(err) end
    cli.call({ "later", tostring(days or 1) }, function(data, call_err)
      if data == nil then return fail(call_err) end
      notify(("%s 推到 %s"):format(data.path, text(data.due)))
    end)
  end)
end

--- `:WhDone`：了结刚读那篇。
function M.done()
  if not guard_clean() then return end
  root(function(_, err)
    if err ~= nil then return fail(err) end
    cli.call({ "done" }, function(data, call_err)
      if data == nil then return fail(call_err) end
      notify(("了结 %s"):format(data.path or data.id or ""))
    end)
  end)
end

--- 把一段已经算好的题面或答案放进临时缓冲区。不写库里的文件。
local function show_text(text)
  local buf = vim.api.nvim_create_buf(false, true)
  local lines = vim.split(text or "", "\n", { plain = true })
  if #lines == 0 then
    lines = { "" }
  end
  vim.api.nvim_buf_set_lines(buf, 0, -1, false, lines)
  vim.bo[buf].buftype = "nofile"
  vim.bo[buf].bufhidden = "wipe"
  vim.bo[buf].modifiable = false
  vim.api.nvim_set_current_buf(buf)
end

--- 阅读时遮住当前缓冲区里的挖空。WhNext / WhQueue 打开笔记时也会走这里。
function M.conceal_current()
  return cloze.conceal()
end

function M.cloze_namespace()
  return cloze.namespace()
end

--- `:WhCard`：把当前文件里已经写好的挖空收成卡片。
function M.card()
  if not guard_clean() then
    return
  end
  root(function(_, err)
    if err ~= nil then
      return fail(err)
    end
    local name = vim.api.nvim_buf_get_name(0)
    local args = { "card" }
    if name ~= "" then
      args = { "card", relative(name) }
    end
    cli.call(args, function(data, call_err)
      if data == nil then
        return fail(call_err)
      end
      local created = data.created or {}
      if #created == 0 then
        notify("没有新的挖空可收。")
        return
      end
      notify(("收成 %d 张卡片"):format(#created))
    end)
  end)
end

--- `:WhReview`：题面进临时缓冲区，答案不在里面。
--- path 给定时复习那一张，否则复习队列里第一张到期卡。
function M.review(path)
  root(function(_, err)
    if err ~= nil then
      return fail(err)
    end
    local args = { "review" }
    if type(path) == "string" and path ~= "" then
      args = { "review", path }
    end
    cli.call(args, function(data, call_err)
      if data == nil then
        return fail(call_err)
      end
      show_text(data.prompt or "")
      state.last = data.path
      notify(("答案已遮住：%s %s"):format(data.path or "", data.cloze or ""))
    end)
  end)
end

--- `:WhFlip`：揭开刚读或刚复习的答案，放进临时缓冲区。
function M.flip()
  root(function(_, err)
    if err ~= nil then
      return fail(err)
    end
    cli.call({ "flip" }, function(data, call_err)
      if data == nil then
        return fail(call_err)
      end
      cloze.clear()
      show_text(data.answer or "")
      notify("答案已揭开")
    end)
  end)
end

--- `:WhGrade again|hard|good|easy`
function M.grade(rating)
  root(function(_, err)
    if err ~= nil then
      return fail(err)
    end
    cli.call({ "grade", rating }, function(data, call_err)
      if data == nil then
        return fail(call_err)
      end
      notify(("%s 评 %s，下次 %s"):format(data.path or "", data.grade or rating, text(data.due)))
    end)
  end)
end

function M.setup(opts)
  opts = opts or {}
  cli.configure({ cmd = opts.cmd or "wh", root = nil })
  state.root = opts.root and (opts.root:gsub("\\", "/"):gsub("/+$", "")) or nil
  if state.root ~= nil then cli.configure({ root = state.root }) end

  local function command(name, run, desc, nargs)
    vim.api.nvim_create_user_command(name, function(args)
      run(args)
    end, { desc = desc, nargs = nargs or 0 })
  end

  command("WhQueue", function() M.queue() end, "文火：看今日队列")
  command("WhNext", function() M.next() end, "文火：读下一条")
  command("WhCut", function() M.cut() end, "文火：切当前文件的高亮")
  command("WhPoint", function() M.point() end, "文火：在光标处记阅读点")
  command("WhLater", function(args)
    M.later(args.fargs[1] and tonumber(args.fargs[1]) or 1)
  end, "文火：推后 n 天", "?")
  command("WhDone", function() M.done() end, "文火：了结刚读那篇")
  command("WhCard", function() M.card() end, "文火：把挖空收成卡片")
  command("WhReview", function() M.review() end, "文火：复习一张卡片，答案先遮住")
  command("WhFlip", function() M.flip() end, "文火：揭开答案")
  command("WhGrade", function(args)
    M.grade(args.fargs[1] or "")
  end, "文火：给刚揭开的卡片打分", 1)

  -- 大写 W。AstroNvim 的 <Leader>w 是窗口组，文火不占用那一组。
  local maps = {
    { "<Leader>Wq", "<cmd>WhQueue<CR>", "文火：队列" },
    { "<Leader>Wn", "<cmd>WhNext<CR>", "文火：下一条" },
    { "<Leader>Wc", "<cmd>WhCut<CR>", "文火：切高亮" },
    { "<Leader>Wp", "<cmd>WhPoint<CR>", "文火：阅读点" },
    { "<Leader>Wl", "<cmd>WhLater<CR>", "文火：推后一天" },
    { "<Leader>Wd", "<cmd>WhDone<CR>", "文火：了结" },
    { "<Leader>Wk", "<cmd>WhCard<CR>", "文火：收成卡片" },
    { "<Leader>Wf", "<cmd>WhFlip<CR>", "文火：翻牌" },
    { "<Leader>Wa", "<cmd>WhGrade again<CR>", "文火：评 again" },
    -- `<Leader>Wh` 留给用户：普通模式和可视模式把当前词或选区包成 ==...==。
    -- 用户的配置在 setup 之后才绑这个键，这里不能占用。
    { "<Leader>Ws", "<cmd>WhGrade hard<CR>", "文火：评 hard（生疏）" },
    { "<Leader>Wg", "<cmd>WhGrade good<CR>", "文火：评 good" },
    { "<Leader>We", "<cmd>WhGrade easy<CR>", "文火：评 easy" },
  }
  for _, spec in ipairs(maps) do
    vim.keymap.set("n", spec[1], spec[2], { desc = spec[3], silent = true })
  end

  notify("装好了：:WhQueue :WhNext :WhCut :WhPoint :WhLater :WhDone :WhCard :WhReview :WhFlip :WhGrade")
end

return M
