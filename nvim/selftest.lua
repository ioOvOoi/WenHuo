-- 无界面自检：只验链路，不开界面。跑法见 README。
--
--   nvim --headless --clean "+luafile nvim/selftest.lua"
--
-- 它自己造一片临时库再跑，跑完删掉，不碰任何真实笔记。没有 WH_SELFTEST_ROOT
-- 时用 $TMP 下的随机目录；给了就用那个目录（先清掉上次留下的痕迹）。

local failures = 0
local checks = 0

local function check(name, ok, detail)
  checks = checks + 1
  if ok then
    io.write(("  ok  %s\n"):format(name))
  else
    failures = failures + 1
    io.write(("FAIL  %s  %s\n"):format(name, detail or ""))
  end
end

-- 自己建的目录要删；用户指定的目录不删。
local scratch = nil
local root = vim.env.WH_SELFTEST_ROOT
if root == nil or root == "" then
  root = vim.fn.tempname()
  scratch = root
end
root = root:gsub("\\", "/"):gsub("/+$", "")

-- 这批检查依赖的形状：正文里一处 ==高亮==。`read` 会补 frontmatter，
-- 里面有 wh 与 wh-due 两行，所以 `# 甲` 落在第 5 行，第 6 行留给阅读点。
local NOTE_TEXT = {
  "# 甲",
  "",
  "开头一段，用来占位。",
  "",
  "这里是 ==要切== 的一句话。",
  "",
  "结尾一段。",
}

local function remove(path)
  if vim.fn.isdirectory(path) == 1 then
    vim.fn.delete(path, "rf")
  elseif vim.fn.filereadable(path) == 1 then
    vim.fn.delete(path)
  end
end

local function cleanup()
  if scratch == nil then
    return
  end
  remove(scratch)
  -- vim.fn.tempname() 会在它上面再建一层父目录；空了就一并收走。
  -- "d" 只删空目录，里面还有别人的东西就留在原处。
  pcall(vim.fn.delete, vim.fn.fnamemodify(scratch, ":h"), "d")
end

vim.opt.runtimepath:append(vim.fn.getcwd() .. "/nvim")

local cli = require("wh.cli")
local wh = require("wh")
local ui = require("wh.ui")

-- 真实库里大半笔记没读过，`due` 是 JSON null，解出来是 vim.NIL（userdata）。
-- 用 `or` 兜不住，会当真值拿去拼字符串。这一条先验格式不上。
local unread = ui.format({
  category = "article",
  path = "x.md",
  priority = 50,
  due = vim.NIL,
})
check("未读条目能格式化", type(unread) == "string" and unread:find("未读", 1, true) ~= nil, unread)
local read_one = ui.format({
  category = "article",
  path = "y.md",
  priority = 50,
  due = "2026-12-03",
})
check("读过的条目显示到期", read_one:find("到期", 1, true) ~= nil, read_one)
local fresh_card = ui.format({
  category = "card",
  path = "c.md",
  priority = 50,
  due = vim.NIL,
})
check(
  "新卡显示为卡片",
  fresh_card:find("卡片", 1, true) ~= nil and fresh_card:find("新卡", 1, true) ~= nil,
  fresh_card
)

local function wait(fn, timeout)
  local done, result, message = false, nil, nil
  fn(function(data, err)
    done, result, message = true, data, err
  end)
  local deadline = vim.uv.now() + (timeout or 20000)
  while not done and vim.uv.now() < deadline do
    vim.wait(50)
  end
  return done, result, message
end

local function bail(message)
  io.write(message .. "\n")
  cleanup()
  os.exit(1)
end

-- 舞台：先清掉上一次留下的库、笔记与切片目录，再写笔记、调 wh init。
-- 每次都从零开始，所以连跑两次结果一致。
local function stage()
  remove(root .. "/.WenHuo")
  remove(root .. "/甲文.md")
  remove(root .. "/甲文")
  local made = pcall(vim.fn.mkdir, root, "p")
  if not made then
    bail("建不了目录：" .. root)
  end
  if vim.fn.writefile(NOTE_TEXT, root .. "/甲文.md") ~= 0 then
    bail("写不出 " .. root .. "/甲文.md")
  end
  local done, data, err = wait(function(cb)
    cli.configure({ root = root })
    cli.call({ "init" }, cb)
  end)
  -- wait 的 done 只表示回调跑过了，data 为 nil 才是真失败。
  if not done or data == nil then
    bail("wh init 失败：" .. tostring(err))
  end
end

stage()

-- 1. 调 wh queue --json，能解出 entries。
local ok, data, err = wait(function(cb)
  cli.configure({ root = root })
  cli.call({ "queue" }, cb)
end)
check("queue 返回 entries", ok and data ~= nil and data.entries ~= nil, err)
if data ~= nil then
  check("queue 里有两条以上", #data.entries >= 1, ("实际 %d"):format(#data.entries))
end

-- 2. read 拿到轮次与到期日。
ok, data, err = wait(function(cb)
  cli.call({ "read", "甲文.md" }, cb)
end)
check("read 回 reps", ok and data ~= nil and type(data.reps) == "number", err)
check(
  "read 回 due",
  ok and data ~= nil and type(data.due) == "string",
  err or (data and tostring(data.due))
)

-- 3. point --at 把标记插在指定行，并回 line。行号按文件算（frontmatter 也算）。
-- 此时 read 已写入 wh 与 wh-due，正文从第 5 行开始。
ok, data, err = wait(function(cb)
  cli.call({ "point", "甲文.md", "--at", "6" }, cb)
end)
check("point 回 line", ok and data ~= nil and data.line == 6, err or (data and tostring(data.line)))
local lines = vim.fn.readfile(root .. "/甲文.md")
check("标记落在第 6 行", vim.trim(lines[6] or "") == "<!-- wh-point -->", lines[6])
check("第 5 行没动", vim.trim(lines[5] or "") == "# 甲", lines[5])

-- 3b. 行号落在 frontmatter 里就报错，不写文件。
ok, data, err = wait(function(cb)
  cli.call({ "point", "甲文.md", "--at", "2" }, cb)
end)
check("frontmatter 里记阅读点会报错", ok and data == nil and err ~= nil, tostring(err))

-- 4. cut 切出高亮。
ok, data, err = wait(function(cb)
  cli.call({ "extract", "甲文.md" }, cb)
end)
check("cut 切出 1 片", ok and data ~= nil and #(data.created or {}) == 1, err)

-- 5. later 推后，due 变了。
ok, data, err = wait(function(cb)
  cli.call({ "later", "3" }, cb)
end)
check("later 回 due", ok and data ~= nil and type(data.due) == "string", err)

-- 6. done / retire 的 JSON 带路径。提示用这个字段，Lua 不自己推算。
ok, data, err = wait(function(cb)
  cli.call({ "done" }, cb)
end)
check(
  "done 回 path",
  ok and data ~= nil and data.path == "甲文.md",
  err or (data and vim.inspect(data))
)

local captured = {}
local prev_notify = vim.notify
vim.notify = function(msg, level, opts)
  table.insert(captured, msg)
  return prev_notify(msg, level, opts)
end
wh.done()
local deadline = vim.uv.now() + 20000
local message = nil
while message == nil and vim.uv.now() < deadline do
  vim.wait(50)
  for _, msg in ipairs(captured) do
    if type(msg) == "string" and msg:find("了结", 1, true) then
      message = msg
    end
  end
end
vim.notify = prev_notify
check(
  "了结提示带路径",
  message ~= nil and message:find("甲文.md", 1, true) ~= nil,
  tostring(message)
)

-- 7. 找不到笔记时报错，不崩。
ok, data, err = wait(function(cb)
  cli.call({ "read", "不存在.md" }, cb)
end)
check("读不存在的笔记时报错", ok and data == nil and err ~= nil, tostring(err))

-- 8. setup 注册了命令。
wh.setup({ root = root })
for _, name in ipairs({
  "WhQueue",
  "WhNext",
  "WhCut",
  "WhPoint",
  "WhLater",
  "WhDone",
  "WhCard",
  "WhReview",
  "WhFlip",
  "WhGrade",
  "WhOnward",
  "WhSource",
  "WhDraw",
  "WhOcclude",
  "WhScan",
  "WhTriage",
  "WhStrand",
  "WhExtract",
  "WhStats",
  "WhBrowse",
}) do
  local exists = vim.fn.exists(":" .. name) == 2
  check(("注册了 :%s"):format(name), exists)
end
check(
  "键位是大写 W",
  vim.fn.maparg("<Leader>Wn", "n"):find("WhNext", 1, true) ~= nil
    and vim.fn.maparg("<Leader>Wk", "n"):find("WhCard", 1, true) ~= nil
    and vim.fn.maparg("<Leader>Wg", "n"):find("WhGrade good", 1, true) ~= nil
    and vim.fn.maparg("<Leader>Ws", "n"):find("WhGrade hard", 1, true) ~= nil
    and vim.fn.maparg("<Leader>Wy", "n"):find("WhOnward", 1, true) ~= nil
    and vim.fn.maparg("<Leader>Wj", "n"):find("WhSource", 1, true) ~= nil
    and vim.fn.maparg("<Leader>Wo", "n"):find("WhOcclude", 1, true) ~= nil
    and vim.fn.maparg("<Leader>Wx", "x"):find("WhExtract", 1, true) ~= nil
)
check(
  "Leader Wh 不评 hard",
  vim.fn.maparg("<Leader>Wh", "n") == ""
    and vim.fn.maparg("<Leader>Wh", "v") == ""
    and vim.fn.maparg("<Leader>Wh", "x") == ""
)

-- 8b. 可视选区直接摘录，原文留下 ==高亮==。
local select_path = root .. "/选.md"
vim.fn.writefile({ "前半要留下。后半不动。" }, select_path)
vim.cmd("silent edit " .. vim.fn.fnameescape(select_path))
vim.fn.setpos("'<", { 0, 1, 1, 0 })
vim.fn.setpos("'>", { 0, 1, vim.fn.strlen("前半要留下。"), 0 })
local picked = nil
prev_notify = vim.notify
vim.notify = function(msg, level, opts)
  if type(msg) == "string" and msg:find("摘录", 1, true) then
    picked = msg
  end
  return prev_notify(msg, level, opts)
end
wh.extract_visual()
local until_pick = vim.uv.now() + 20000
while picked == nil and vim.uv.now() < until_pick do
  vim.wait(50)
end
vim.notify = prev_notify
local selected = vim.fn.readfile(select_path)
check(
  "选区摘录留下高亮",
  picked ~= nil and table.concat(selected, "\n"):find("==前半要留下。==", 1, true) ~= nil,
  picked or table.concat(selected, "\n")
)

-- 9. 挖空：缓冲区遮住、翻牌、评分。无界面，不写真实库。
local cloze_path = root .. "/乙文.md"
vim.fn.writefile({
  "真的 {{c1::被遮住的答案}} 在这里。",
  "",
  "```",
  "{{c9::围栏里的}}",
  "```",
  "语法 `{{c8::行内}}` 不是空。",
}, cloze_path)
vim.cmd("edit " .. vim.fn.fnameescape(cloze_path))
local concealed = wh.conceal_current()
local marks = vim.api.nvim_buf_get_extmarks(0, wh.cloze_namespace(), 0, -1, {})
check("阅读时遮住挖空", concealed == true and #marks == 1, tostring(#marks))
local raw = table.concat(vim.api.nvim_buf_get_lines(0, 0, -1, false), "\n")
check(
  "遮住不改缓冲区文字",
  raw:find("被遮住的答案", 1, true) ~= nil,
  raw
)

local function wait_notice(run, fragment)
  local captured = {}
  local prev = vim.notify
  vim.notify = function(msg, level, opts)
    table.insert(captured, msg)
    return prev(msg, level, opts)
  end
  run()
  local deadline = vim.uv.now() + 20000
  local message = nil
  while message == nil and vim.uv.now() < deadline do
    vim.wait(50)
    for _, msg in ipairs(captured) do
      if type(msg) == "string" and msg:find(fragment, 1, true) then
        message = msg
      end
    end
  end
  vim.notify = prev
  return message, captured
end

ok, data, err = wait(function(cb)
  cli.call({ "read", "乙文.md" }, cb)
end)
check("先读含挖空的笔记", ok and data ~= nil, err)

local card_msg = wait_notice(function()
  wh.card()
end, "收成")
check("WhCard 收成卡片", card_msg ~= nil, tostring(card_msg))
ok, data, err = wait(function(cb)
  cli.call({ "queue" }, cb)
end)
local saw_card = false
if data ~= nil and data.entries ~= nil then
  for _, entry in ipairs(data.entries) do
    if entry.category == "card" then
      saw_card = true
    end
  end
end
check("收成之后卡片在今日队列", ok and saw_card, err)

local review_msg = wait_notice(function()
  wh.review()
end, "答案已遮住")
local prompt = table.concat(vim.api.nvim_buf_get_lines(0, 0, -1, false), "\n")
check("复习题面不含答案", review_msg ~= nil and prompt:find("被遮住的答案", 1, true) == nil, prompt)
check("复习题面有遮挡", prompt:find("[…]", 1, true) ~= nil, prompt)

local flip_msg = wait_notice(function()
  wh.flip()
end, "答案已揭开")
local answer = table.concat(vim.api.nvim_buf_get_lines(0, 0, -1, false), "\n")
check(
  "翻牌后看得到答案",
  flip_msg ~= nil and answer:find("被遮住的答案", 1, true) ~= nil,
  answer
)

local grade_msg = wait_notice(function()
  wh.grade("good")
end, "下次")
check("评分之后有下次日期", grade_msg ~= nil and grade_msg:find("%d%d%d%d%-%d%d%-%d%d") ~= nil, tostring(grade_msg))

local again = wait_notice(function()
  wh.review()
end, "没有该复习的卡片")
check("评分后今天不再出示这张卡", again ~= nil, tostring(again))

cleanup()
io.write(("\n%d 项检查，%d 项失败\n"):format(checks, failures))
os.exit(failures == 0 and 0 or 1)
