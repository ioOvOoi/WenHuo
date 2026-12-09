--- 把缓冲区里的 {{cN::答案}} 遮成 […]，不改文件（ADR 0041：呈现是客户端的事）。
--- 只盖显示。翻牌时清掉遮罩，正文仍是原来的标记。

local M = {}

local ns = vim.api.nvim_create_namespace("wh-cloze")

function M.namespace()
  return ns
end

local function inside(index, ranges)
  for _, range in ipairs(ranges) do
    if index >= range[1] and index < range[2] then
      return true
    end
  end
  return false
end

--- 代码围栏的 [start, end) 字节区间，Lua 下标从 1 起。
local function fenced_ranges(text)
  local ranges = {}
  local open = nil
  local line_start = 1
  local i = 1
  while i <= #text + 1 do
    if i == #text + 1 or text:sub(i, i) == "\n" then
      local line = text:sub(line_start, i - 1)
      if line:match("^%s*```") or line:match("^%s*~~~") then
        if open == nil then
          open = line_start
        else
          ranges[#ranges + 1] = { open, i }
          open = nil
        end
      end
      line_start = i + 1
    end
    i = i + 1
  end
  if open ~= nil then
    ranges[#ranges + 1] = { open, #text + 1 }
  end
  return ranges
end

--- 同一行里成对反引号包住的 [start, end)。
local function inline_ranges(text)
  local ranges = {}
  local line_start = 1
  local i = 1
  while i <= #text + 1 do
    if i == #text + 1 or text:sub(i, i) == "\n" then
      local line = text:sub(line_start, i - 1)
      local j = 1
      while j <= #line do
        if line:sub(j, j) ~= "`" then
          j = j + 1
        else
          local open_len = 0
          while j + open_len <= #line and line:sub(j + open_len, j + open_len) == "`" do
            open_len = open_len + 1
          end
          local k = j + open_len
          local close_end = nil
          while k <= #line do
            if line:sub(k, k) ~= "`" then
              k = k + 1
            else
              local run = 0
              while k + run <= #line and line:sub(k + run, k + run) == "`" do
                run = run + 1
              end
              if run == open_len then
                close_end = k + run
                break
              end
              k = k + run
            end
          end
          if close_end == nil then
            j = j + open_len
          else
            ranges[#ranges + 1] = { line_start + j - 1, line_start + close_end - 1 }
            j = close_end
          end
        end
      end
      line_start = i + 1
    end
    i = i + 1
  end
  return ranges
end

--- 1 起的字节下标变成 0 起的行列。byte 可以是 #text+1，表示末尾之后。
local function byte_to_pos(text, byte)
  if byte < 1 then
    byte = 1
  end
  local limit = math.min(byte, #text + 1)
  local row = 0
  local line_start = 1
  local i = 1
  while i < limit do
    if text:sub(i, i) == "\n" then
      row = row + 1
      line_start = i + 1
    end
    i = i + 1
  end
  return row, limit - line_start
end

local function holes(text)
  local banned = {}
  for _, range in ipairs(fenced_ranges(text)) do
    banned[#banned + 1] = range
  end
  for _, range in ipairs(inline_ranges(text)) do
    banned[#banned + 1] = range
  end
  local found = {}
  local i = 1
  while i <= #text do
    local start, open_end = text:find("{{c%d+::", i)
    if start == nil then
      break
    end
    if inside(start, banned) then
      i = open_end + 1
    else
      local close = text:find("}}", open_end + 1, true)
      local nested = text:find("{{", open_end + 1, true)
      if close == nil or (nested ~= nil and nested < close) then
        i = open_end + 1
      else
        found[#found + 1] = { start, close + 2 }
        i = close + 2
      end
    end
  end
  return found
end

--- 在缓冲区上盖住挖空。原文不动。
function M.conceal(bufnr)
  bufnr = bufnr or vim.api.nvim_get_current_buf()
  vim.api.nvim_buf_clear_namespace(bufnr, ns, 0, -1)
  local lines = vim.api.nvim_buf_get_lines(bufnr, 0, -1, false)
  local text = table.concat(lines, "\n")
  local any = false
  for _, span in ipairs(holes(text)) do
    local srow, scol = byte_to_pos(text, span[1])
    local erow, ecol = byte_to_pos(text, span[2])
    vim.api.nvim_buf_set_extmark(bufnr, ns, srow, scol, {
      end_row = erow,
      end_col = ecol,
      conceal = "",
      virt_text = { { "[…]", "Comment" } },
      virt_text_pos = "inline",
    })
    any = true
  end
  if any then
    vim.wo.conceallevel = 2
    vim.wo.concealcursor = "n"
  end
  return any
end

function M.clear(bufnr)
  bufnr = bufnr or vim.api.nvim_get_current_buf()
  vim.api.nvim_buf_clear_namespace(bufnr, ns, 0, -1)
end

return M
