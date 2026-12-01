--- 调 `wh` 的唯一入口。
---
--- 只做三件事：拼参数、等进程、解 JSON。所有领域判断都在 CLI 里，这里不补算
--- （ADR 0040：Lua 不写文件）。

local M = {}

local config = { cmd = "wh", root = nil }

function M.configure(opts)
  config = vim.tbl_extend("force", config, opts or {})
end

local function trim(text)
  return (text:gsub("^%s+", ""):gsub("%s+$", ""))
end

--- 调一次 wh。callback 在 vim.schedule 里跑，所以它可以安全地碰缓冲区。
--- 回调签名：callback(data, err)，成功时 err 为 nil，失败时 data 为 nil。
function M.call(args, callback, opts)
  local argv = { config.cmd }
  vim.list_extend(argv, args)
  table.insert(argv, "--json")
  if config.root ~= nil then
    table.insert(argv, "--root")
    table.insert(argv, config.root)
  end

  local options = vim.tbl_extend("force", { text = true }, opts or {})

  local ok, system_err = pcall(vim.system, argv, options, function(result)
    vim.schedule(function()
      if result.code ~= 0 then
        local message = trim(result.stderr or "")
        if message == "" then
          message = ("wh 退出码 %d"):format(result.code)
        end
        callback(nil, message)
        return
      end
      local decoded, parsed = pcall(vim.json.decode, result.stdout or "")
      if not decoded then
        callback(nil, "wh 的输出不是 JSON：" .. (result.stdout or ""))
        return
      end
      callback(parsed, nil)
    end)
  end)

  if not ok then
    callback(nil, tostring(system_err))
  end
end

return M
