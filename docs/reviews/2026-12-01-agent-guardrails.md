# 回顾：agent 护栏（阅读点改造之后）

看的是 2026-12-01 这一程：把阅读点从流水里的原文锚点改成正文里一行注释（#9）。只提**环境**改进，不改产品代码。

## 现状

`docs/reviews/2026-11-30-retro.md` 已经提过一轮。这一轮只补它没看见的、以及它看见但没处置的。

这一程犯过的错，按代价排：

| 错                                                       | 谁发现的   | 本可以被谁拦住                                 |
| -------------------------------------------------------- | ---------- | ---------------------------------------------- |
| `findReadPoint` 写了却没有生产调用者，`wh read` 仍从头打 | 两轴审查   | 没有守卫；类型与测试都不看「导出有没有人用」   |
| 纯 CR 文件的行尾会被改写成 LF                            | 两轴审查   | 已有 `dominantEol`，但它是私有的、只数两种行尾 |
| 未闭合围栏能写出一个 `findReadPoint` 读不回来的标记      | 两轴审查   | 没有守卫                                       |
| `TopicState.read` 一直没人写，`--json` 恒回 `null`       | 两轴审查   | 没有守卫                                       |
| 我在 retro 里建议「加 CI」，而 CI 早在 `101e4c3` 就有了  | 我自己覆盘 | 没有导航指针指向 `docs/reviews/`               |
| 提交里混进 prettier 的纯格式 diff（`SPEC.md` 58 行）     | 我自己     | 没人预见过钩子会改 Markdown                    |

## 候选（按严重度）

### 1. `lint:boundaries` 只扫 `packages/`（已修）

`package.json` 是 `depcruise packages`，`.dependency-cruiser.cjs` 的规则全部锚在 `PACKAGES_ROOT`。也就是说除了 `no-circular`，其余四条规则对 `core/` 与 `cli/` 根本不生效，而 `no-circular` 那一条从来没被跑过。

**已做**：改成 `depcruise core cli packages`。实测 42 modules、100 dependencies，无违规。

### 2. `AGENTS.md` 描述的检查命令是错的，钩子也没写（已修）

它写 `npm run check` = `tsc --noEmit` + `node --test`，漏了 `lint:boundaries`。全篇也没提 `.husky/pre-commit` 会跑 prettier，于是提交里出现大面积格式 diff 时，agent 与人都不知道这是预期还是事故。

**已做**：描述改成三段真实命令；提交一节补上钩子行为、格式 diff 的处置、`--root` 临时库的规矩。

### 3. 导航指针缺一条，导致 retro 重复劳动（已修）

`AGENTS.md` 指向 `docs/adr/`、`docs/research/`、`GLOSSARY.md`，唯独不指向 `docs/reviews/`。上一轮的 retro 已经把「CI 缺席」推到「已做」，这一轮我还是先提了一遍，白写一段。

**已做**：`AGENTS.md` 加一行指向 `docs/reviews/`，措辞是「提改进建议前先读这里」。

### 4. 验证方式只在会话里，没写下来（已修）

这一轮的验收（临时库 `--root`、直接 import `core/` 取证、429 之后自己跑命令）全靠临场拼。下一轮换个会话就丢了。

**已做**：`docs/agents/verify.md`，并在 `AGENTS.md` 的 Agent skills 块里指过去。

### 5. 导出没有人引用，分不清「死代码」与「给阶段 2 留的」（建议做，但要先有标记）

本轮最贵的那个错——`findReadPoint` 写完没人调——两轴审查才发现。`tsc` 不报，测试只测函数本身，边界检查只看 import 方向。

实测全仓（排除测试文件）的情况：

| 类别                          | 数量 | 例子                                                                                                                                                                                             |
| ----------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 完全无人引用                  | 12   | `MemoryState`、`DESIRED_RETENTION`、`firstMemory`、`nextMemory`、`nextIntervalDays`、`LenientNdjson`、`lastReadDay`、`QueueInput`、`QueueResult`、`ScanResult`、`FormatOptions`、`LoadedJournal` |
| 只有本文件用（`export` 多余） | 16   | `isEligible`、`toRelative`、`PointEvent`、`ClozeMark`、`ReadPointMark`、`QueueFlags`                                                                                                             |
| 只有测试在用                  | 20   | `parseClozes`、`renderCloze`、`stripMarks`、`promotionFor`、`JSON_FIELDS`                                                                                                                        |

关键在于**第一类里大多数是对的**：`core/fsrs.ts` 整个文件是阶段 2 的卡片调度，`schedule.ts` 的注释就写了「那套在 core/fsrs.ts，阶段 1 没有调用者」。`core/queue.ts` 的 `QueueInput` 在函数签名里出现，只是正则判不准。

所以直接加「所有导出必须被引用」的测试会一次红十几个，且真需要留的那几个无法豁免。

**没做**：先要一条能区分的标记。两个选择——

1. 给阶段 2 的导出加 `@reserved 阶段 2` 注释，检查跳过带这个标记的；
2. 不要机械检查，改成审查规则：「新增的导出若无调用者，提交正文必须说明。」

第 2 种更便宜，但只能拦住被审查到的。

### 6. 阶段 2 的预留代码没有任何可搜索的标记（观察）

`parseClozes`、`renderCloze`、`stripMarks` 这三个函数加起来一百多行，生产代码一处不用，只有测试在跑。`core/fsrs.ts` 整个文件同理。

这不是死代码，是阶段 2 的地基。但代码里唯一的线索是 `schedule.ts` 与 `types.ts` 里各一句注释，`rg` 搜不到统一关键词。agent 读到这里只能靠猜。

**做法**：约定一个可搜索的标记（比如注释里写 `阶段 2`），写进 `GLOSSARY.md` 或 `SPEC.md`，别只散在注释里。这样第 5 项的机械检查也有豁免依据。

### 7. `wh point` 的 `at` 参数目前没人传（观察）

ADR 0042 与票面都写了「插到光标处，将来接 nvim」，所以参数保留是对的。但 `#7` 落地前，它只有测试在用。等 `#7` 做完若还没人传，就该删。

## 判断

只有一条值得变成机器检查：**导出引用检查**，而它卡在一个先决条件上——得先能用标记区分「死代码」与「给阶段 2 留的」。其余都是「文档没写清楚」，已经补上。

剩下的改进不是检查，是**导航**：这个仓库的文档已经够多，问题是 agent 不知道哪份存在过。往 `AGENTS.md` 加指针比加规矩便宜。
