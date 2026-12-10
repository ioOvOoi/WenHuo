# WenHuo（文火）

把一本 Obsidian vault 变成一条可读完、可回忆的队列。概念照搬 SuperMemo 的渐进阅读，卡片算法用 FSRS。

- 命令：`wh`，入口 `cli/main.ts`（`wh` / `wh next` / `wh cut` / `wh later` / `wh done`；挖空：`wh card` / `wh review` / `wh flip` / `wh grade`；遮挡：`wh box` / `wh occlude` / `wh draw`；线：`wh strand`；分诊：`wh triage`；过载：`wh auto-postpone` / `wh mercy`；子集：`wh subset`；浏览：`wh browse` / `wh tree` / `wh stats`；`wh origin` / `wh forget` / `wh remember` / `wh mark`）。阅读轮次与卡片都走 FSRS-7。导入、改写、媒体断点、沿链接复习不进核心，交给阅读路径之外的 AI。
- 检查：`npm run check`（`tsc --noEmit` + `depcruise` + `node --test`）
- 领域词汇：`GLOSSARY.md`。改代码前先读，命名按它，不用它标了 `_Avoid_` 的词
- 决策：`docs/adr/`。输出与既有 ADR 冲突时明确点出来，不静默覆盖
- 调研：`docs/research/`。渐进阅读的原始原则与出处在这里
- 回顾与评审：`docs/reviews/`。提改进建议前先读这里，已经判定过的事别再重提
- 包是深模块：新增或导入一个包之前先读 [packages/README.md](./packages/README.md)

## Agent skills

### Issue tracker

GitHub Issues in `ioOvOoi/WenHuo`, driven by the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Verify

How to prove a change runs before you commit it. See `docs/agents/verify.md`.

### Triage labels

The five canonical roles, label strings unchanged. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Git 工作流

本仓库的历史就是工作流本身。每一步照这里做，不要临时发明。

### 分支

| 分支            | 是什么                               | 谁能进                                   |
| --------------- | ------------------------------------ | ---------------------------------------- |
| `main`          | 用户拿到的版本，任何时候拉下来都能跑 | 只从 `dev` 合入，且 `npm run check` 全绿 |
| `dev`           | 日常集成分支                         | 所有小步分支合进来                       |
| `<type>/<slug>` | 一小步                               | 从 `dev` 切，做完合回 `dev` 后删除       |

`<type>` 只能是 `feat` `fix` `docs` `refactor` `test` `chore` `ci` `build` `perf` `style` `revert`。`<slug>` 用小写英文与连字符，两到四个词：`feat/cli-daily-verbs`、`fix/postpone-due-base`。

已知偏差：提交 `101e4c3` 用了 `ci(repo):`，当时这份清单只有六种，已发生不改历史。

### 一小步是什么

一次能说清「为什么改」的改动，改完仓库仍能跑。边界：

- 加一条命令、改一条重放规则、修一个 bug、写一份 ADR 并改对应代码，各算一小步。
- 「加了三个命令并顺手重构」不算，拆开。
- 跨 `core/` 与 `cli/` 而互不依赖的改动，拆成两次提交。

每一步一个提交，不攒。攒起来的那次提交没人读得懂。

### 提交

标题 `type(scope): subject`：

- `scope` 必填，用领域词或目录名：`core` `cli` `queue` `journal` `adr` `glossary` `repo`。
- `subject` 中文，一句话说做了什么，句尾不加句号。

正文中文，至少两段：

1. **为什么**：上一版哪里不对，或哪条 ADR 要求这样做。
2. **验证**：`npm run check` 的真实数字，例如 `npm run check：128 项通过`。没跑就写没跑，不估算、不沿用旧数字。

改了既有决定时，正文写 `Supersedes: ADR-00xx`。

提交前 `.husky/pre-commit` 会跑 prettier、`npm run typecheck`、`npm run test`。prettier 改了你 `git add` 的文件是预期的，不用回滚；混进大面积纯格式 diff 时拆成单独一次提交。验收用 `--root` 指向临时库，别在仓库根或真实 vault 上跑写命令（见 `docs/agents/verify.md`）。

### 流程

```bash
git switch dev
git switch -c feat/cli-daily-verbs
# 改代码
npm run check
git add -A
git commit -m "feat(cli): 日常动词不打路径" -m "为什么：每读一篇都要打路径，把导航成本塞回用户。" -m "验证：npm run check 128 项通过。"
git switch dev
git merge --no-ff feat/cli-daily-verbs
git branch -d feat/cli-daily-verbs
```

- `--no-ff` 留着，历史里看得出「这一串改动是一个完整的小步」。
- 合并前本地必须能跑，`dev` 不允许红。
- 阶段完成（例如阶段 1 能纯终端走完一天）才把 `dev` 合进 `main` 并打标签。

### 禁区

- 不在 `main` 上直接提交。
- 不 force push，不改写已推送的历史。
- 不提交 `node_modules/`、`.env`、`.WenHuo/`、真实 vault 内容。
- 不把半成品合进 `dev` 占位。做不完就留在分支上。

### 中文

代码注释、提交正文、文档、ADR 一律中文。标识符、命令、路径保持原文。
