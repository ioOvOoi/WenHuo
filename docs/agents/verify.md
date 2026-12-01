# 验证

改完代码，怎么证明它真的跑过。

## 一条命令

```bash
npm run check
```

它是 `tsc --noEmit && npm run lint:boundaries && node --test`。三段全绿才算过。报告里写真实数字（`163 项通过`），不估算、不沿用上一次的数字。

`.husky/pre-commit` 跑的是 `lint-staged`（prettier）、`npm run typecheck`、`npm run test`；`lint:boundaries` 只在 `npm run check` 里。提交前跑一次 `check`，别只靠钩子。

## 让 CLI 碰临时库，不碰真实 vault

`wh` 的每条命令都接受 `--root <目录>`。验收涉及写库时，建一个临时目录当根：

```bash
$env:TEMP 下建一个空目录
wh init --root <临时目录>
wh queue --root <临时目录>
```

`--root` 不传时，`wh` 会往当前目录或仓库根写 `.WenHuo/`。**不要**在仓库根跑不带 `--root` 的命令：会留下空流水文件，还得手动删。更不要指向真实 vault（`A:\Projects\NoteObsidian\3_渐进阅读\articles`）做验证，除非票面明确要求首跑。

验收完删掉临时目录。

## core 是纯函数，可以直接 import

`core/` 里的模块不碰文件系统、不读环境变量。边界情况（BOM、CRLF、围栏、越界）用 `node --input-type=module -e` 直接 import 那个模块、喂字符串、断言返回值，比走 CLI 快得多，也更容易看见具体差异。

写进测试的那种，就补 `node:test` 用例，不要留在一次性脚本里。

## 没有自动检查的部分

- 文档改动（`docs/`、`SPEC.md`、`GLOSSARY.md`、`AGENTS.md`）没有检查。看 `git diff` 自己核。
- 格式化由 prettier 决定。钩子会改动你 `git add` 的文件，这是预期的，不用回滚；但如果某次提交混进了大面积纯格式 diff，把它拆成单独一次提交，别塞进功能提交里。

## 证明完了再提交

`AGENTS.md` 的提交正文要求写明「验证：`npm run check` N 项通过」。数字来自你刚跑的那一次。
