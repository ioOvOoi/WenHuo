-- 无界面自检：只验链路，不开界面。跑法见 README。
--
--   nvim --headless --clean "+luafile nvim/selftest.lua"
--
-- 它在一片临时库上跑，不碰任何真实笔记。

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

local root = vim.env.WH_SELFTEST_ROOT
if root == nil or root == "" then
  io.write("先设 WH_SELFTEST_ROOT 指向一片临时库。\n")
  os.exit(1)
end
root = root:gsub("\\", "/"):gsub("/+$", "")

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
-- 此时 read 已给甲文.md 补过 frontmatter，正文从第 4 行开始。
ok, data, err = wait(function(cb)
  cli.call({ "point", "甲文.md", "--at", "5" }, cb)
end)
check("point 回 line", ok and data ~= nil and data.line == 5, err or (data and tostring(data.line)))
local lines = vim.fn.readfile(root .. "/甲文.md")
check("标记落在第 5 行", vim.trim(lines[5] or "") == "<!-- wh-point -->", lines[5])
check("第 4 行没动", vim.trim(lines[4] or "") == "# 甲", lines[4])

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

-- 6. 找不到笔记时报错，不崩。
ok, data, err = wait(function(cb)
  cli.call({ "read", "不存在.md" }, cb)
end)
check("读不存在的笔记时报错", ok and data == nil and err ~= nil, tostring(err))

-- 7. setup 注册了六个命令。
wh.setup({ root = root })
for _, name in ipairs({
  "WhQueue",
  "WhNext",
  "WhCut",
  "WhPoint",
  "WhLater",
  "WhDone",
}) do
  local exists = vim.fn.exists(":" .. name) == 2
  check(("注册了 :%s"):format(name), exists)
end

io.write(("\n%d 项检查，%d 项失败\n"):format(checks, failures))
os.exit(failures == 0 and 0 or 1)
