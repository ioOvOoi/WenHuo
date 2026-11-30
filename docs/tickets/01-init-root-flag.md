# 01 `--root` 在每条命令上同一个意思

- 依据：原型 `prototype/neovim-preview` 实测发现（commit `a34f999`）
- 验收：`node cli/main.ts init --root <绝对路径>` 在 `<绝对路径>` 下建 `.WenHuo`，不在当前目录建

## 现状

`cli/commands.ts:75` 的 `commandInit(cwd)` 只接受 `cwd`，用 `process.cwd()` 建库。而 `cli/run.ts` 的 `init` 分支（`case "init": return await commandInit(cwd);`）不传 `--root`。

其余命令的 `--root` 意思是「指定库根，跳过向上查找」，例如 `commandQueue(cwd, { root })` 里 `flags.root ? flags.root : await requireRoot(cwd)`。

同一个旗标两种语义，脚本会踩。原型 `setup.mjs` 踩过：`.WenHuo/` 被建到了仓库根。

## 要改成什么

`init` 接受 `--root`，语义与其余命令一致：指定库根。不给 `--root` 时仍用当前目录。

## 边界

只改 `cli/commands.ts` 的 `commandInit` 签名与 `cli/run.ts` 的 `init` 分支。不动 `initLibrary`。

新增一条测试：`init --root` 在指定目录建库，当前目录不出现 `.WenHuo`。
