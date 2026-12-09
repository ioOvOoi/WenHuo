--- 浮动窗列队列。选中一行就把它交给调用方。
---
--- 只画，不做判断：条目怎么来、选中之后干什么，都在 init.lua 里。

local M = {}

--- 每行的宽度：中日韩字符占两格，用 strdisplaywidth 而不是 #line。
local function widest(lines)
  local width = 0
  for _, line in ipairs(lines) do
    width = math.max(width, vim.fn.strdisplaywidth(line))
  end
  return width
end

--- 一行长什么样。due 可能是 JSON null（还没读过），vim.json 解出来是 vim.NIL，
--- 不是 nil，所以不能用 `or` 兜。
function M.format(entry)
  local kind = entry.category == "article" and "文章"
    or entry.category == "card" and "卡片"
    or "切片"
  local due
  if type(entry.due) == "string" then
    due = "到期 " .. entry.due
  elseif entry.category == "card" then
    due = "新卡"
  else
    due = "未读"
  end
  return ("%s  %s  P%d  %s"):format(kind, entry.path, entry.priority, due)
end

--- entries 是 `wh queue --json` 里的 entries；on_choice 收到被选中的那一条。
function M.pick(entries, on_choice)
  if #entries == 0 then
    vim.notify("[wh] 队列是空的", vim.log.levels.INFO)
    return
  end

  local lines = {}
  for _, entry in ipairs(entries) do
    lines[#lines + 1] = M.format(entry)
  end

  local buffer = vim.api.nvim_create_buf(false, true)
  vim.api.nvim_buf_set_lines(buffer, 0, -1, false, lines)
  vim.bo[buffer].modifiable = false
  vim.bo[buffer].bufhidden = "wipe"

  local window = vim.api.nvim_open_win(buffer, true, {
    relative = "editor",
    width = math.min(widest(lines) + 2, vim.o.columns - 4),
    height = math.min(#lines, 14),
    row = 2,
    col = 2,
    style = "minimal",
    border = "rounded",
    title = " 今日队列 ",
  })

  local function close()
    if vim.api.nvim_win_is_valid(window) then
      vim.api.nvim_win_close(window, true)
    end
  end

  vim.keymap.set("n", "<CR>", function()
    local row = vim.api.nvim_win_get_cursor(window)[1]
    close()
    local entry = entries[row]
    if entry ~= nil then on_choice(entry) end
  end, { buffer = buffer, desc = "读这一条" })

  vim.keymap.set("n", "q", close, { buffer = buffer, desc = "关掉队列" })
  vim.keymap.set("n", "<Esc>", close, { buffer = buffer, desc = "关掉队列" })
end

return M
