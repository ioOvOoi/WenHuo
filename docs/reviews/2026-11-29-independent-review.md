# 独立评审：领域模型与施工图（2026-11-29）

- 评审者：子 agent `wenhuo-3`（model router, thinking high），独立上下文，只读工具。
- 被评对象：`GLOSSARY.md`、`SPEC.md`、`docs/adr/0001–0028`、`docs/research/incremental-reading-principles.md`、`core/*.ts`。
- 同日的作者自评见 `docs/reviews/2026-11-29-model-review.md`。

## 总判断

模型不自洽，施工顺序也排错了。`roleOf` 用正文内容推断角色，是模型层面无法日常使用的核心缺陷；28 份 ADR 中有 9 份与代码事实冲突且未标 superseded；`.WenHuo` 日志只有 id、没有路径，也没有任何写入器——两条路径都没打通，却已经有 76 个测试全绿。测得越全，越容易误以为模型已经成立。

## A. 领域模型是否自洽 —— 否

| # | 真实输入 | 结果 | 证据 | 严重度 |
|---|---|---|---|---|
| A1 | 库里有一篇《渐进阅读语法》，正文示例写了 `{{c1::间隔效应}}` | 这篇讲语法的文章自己变成 item，退出 topic 队列、占 item 配额、被 FSRS 排程 | `core/types.ts:70-73`；`core/markers.ts:32`（不识别代码围栏/行内代码） | 致命 |
| A2 | 有挖空但没有 `parent` | `roleOf` 返回 item，ADR 0007 与 0027 都要求 item 挂在切片上；`validateTree` 不检查 | `core/types.ts:70-73`；`core/tree.ts:45-60` | 致命 |
| A3 | 挖空解析失败（未闭合、嵌套、重复编号） | `scan` catch 后把 `clozes` 置空 → 该笔记静默降级为 topic/slice，重回阅读队列，FSRS 状态还在 | `core/scan.ts:52-54` | 致命 |
| A4 | 用户把切片里的挖空删掉 | item 变 slice，`stability/difficulty/due` 残留；topic 排程用 `due−last` 反推间隔再 ×2 | `core/types.ts:70-73`；`core/schedule.ts:24-26` | 致命 |
| A5 | 没有 `wh:` 块但正文有挖空 | 判为 item 但无 id；`queue` 用 path 当 noteId | `core/queue.ts:58` | 致命 |
| A6 | 用户把切片挖了一个空 | 永远不能再当 topic 读完，与 0027「切片不自动退场」相反 | `core/types.ts:70-73`；ADR 0027 末段 | 重要 |
| A7 | 从 item 再切一片 | 得到 root→slice→item→slice，0007「卡片是叶节点」无人执行 | `core/tree.ts:65-73` | 重要 |
| A8 | 规则两份实现 | `roleOf` 与 `queue.ts:32 categoryOf` 同判据，`roleOf` 生产代码零调用 | `core/types.ts:70`；`core/queue.ts:32` | 次要 |

模型把「内容特征」当成「身份」，而 0027 自己已说明两者正交。A1/A3/A4/A5/A6 不是边缘案例，真实 Obsidian 库里每条都会遇到。

## B. ADR 之间是否矛盾 —— 是，9 份与代码事实冲突

| # | 冲突 | 证据 | 严重度 |
|---|---|---|---|
| B1 | 0017「发现≠入队」 vs 实现「库里每篇 .md 都是条目」 | ADR 0017；`SPEC.md:35`；`core/queue.ts:40` | 致命 |
| B2 | 0015「先按分诊档」 vs 实现 `priority→due→path`，且模型无「加入顺序」字段 | ADR 0015；`core/queue.ts:44-48`；`core/types.ts:13-35` | 致命 |
| B3 | 0025「没有 .WenHuo」「跑在哪个目录那个目录就是库」 vs 代码向上找库、角色互斥 | ADR 0025；`core/scan.ts:27-39` | 致命 |
| B4 | 0025 内部矛盾：YAML 示例 `parent: "间隔效应"`（标题） vs 正文说存 id | ADR 0025 | 重要 |
| B5 | 0007 不变量 3「卡片正文从切片派生」/ 4「按指纹重连」 vs 0027 自带副本、`promotionFor` 提升全部子节点 | ADR 0007；`core/tree.ts:65-73` | 致命 |
| B6 | 0019/0004/0005/0022 的「来源与内容指纹」无载体：`WhMeta` 无 `source`/指纹，`upsertWh` 重写整块会抹掉手加的键 | `core/types.ts:13-35`；`core/frontmatter.ts:132-137` | 致命 |
| B7 | 0012「连续三次遗忘」不可表示，模型只有累计 `lapses` | ADR 0012；`core/schedule.ts:61` | 重要 |
| B8 | 0013「可读起始日」、0014「本轮完成/未完成」属性不存在 | ADR 0013/0014；`core/journal.ts` | 重要 |
| B9 | 0020 字段名过期（`wh-id`/`wh-source`/「间隔」） | ADR 0020；`core/frontmatter.ts:54-96` | 次要 |
| B10 | 0021 的标签与 `.WenHuo/library.json` 名册已死未标 | ADR 0021；`SPEC.md:36` | 重要 |
| B11 | 0003 的 Biome 不在 devDeps、无配置文件 | ADR 0003；`package.json` | 次要 |
| B12 | 0002「可切回 FSRS-6」无实现，`WhMeta` 是 FSRS-7 专用形状 | ADR 0002；`core/types.ts` | 次要 |
| B13 | **0028 与 journal.ts 权属冲突**：0028 把 priority/retired/parent/阅读点判给人，journal 却为这四者定义了四个事件类型 | ADR 0028；`core/journal.ts` | 致命 |

Status 字段已失去判据作用：「部分失效」无法用二值 Status 表达（0023 的编号机制还活着，0027 只推翻其卡片身份部分）。需要第三种状态，或把 ADR 拆成可独立废弃的条目。

## C. SuperMemo 理念落地 —— 部分失真，一处硬缺失

| # | 失真点 | 证据 | 严重度 |
|---|---|---|---|
| C1 | **入口阀门丢了**：SuperMemo 导入文章是显式动作并按优先级给初始间隔（高 1 天 / 低 30 天）。这里「每篇都是条目」+ priority 全 50 + due 全 null → 首日队列 = 按路径字母序前 10 篇 | `SPEC.md:35`；`core/queue.ts:37-48`；`core/types.ts:57` | 致命 |
| C2 | 优先级继承退化为创建时快照；SuperMemo 由祖先实时派生 | `SPEC.md:74` | 重要 |
| C3 | 摘录缺上下文（Reference Title）：`WhMeta` 无 `source`，0019 的承诺无载体 | `core/types.ts`；研究文档 | 重要 |
| C4 | 阅读点只有 `anchor`，偏移丢失，同句重复即歧义 | `core/journal.ts`；ADR 0016 | 重要 |
| C5 | 挖空后 topic 退场与 0027「还能继续读」相反 | ADR 0027；`core/types.ts:70-73` | 重要 |
| C6 | A-Factor 固定 2.0 十轮后 1024 天；`again` 只顺延 1 天无同日重学；了结永不删子为空的条目 | `core/schedule.ts:26,61` | 次要 |

算法部分（topic 稀释 vs item 记忆、FSRS 打分）落地准确，`schedule.ts` 两路径分离是正确设计。失真的是操作面：入口、优先级派生、摘录上下文、阅读点都没有承载。研究文档自带的「对我们的直接含义」表已双向过期，现在是误导源。

## D. 数据不变量 —— 不能成立，5 处必坏

| # | 场景 | 模型怎么坏 | 证据 | 严重度 |
|---|---|---|---|---|
| D1 | 复制笔记（Ctrl+D、同步冲突副本） | 同 id → `indexById` 抛错，`validateTree` 崩在它本该诊断的那一例上；queue 不走 `indexById`，同一张卡出现两次 | `core/tree.ts:12-18,45`；`core/queue.ts` | 致命 |
| D2 | 手删 `wh:` 块 | `id` 缺失 → 整块作废；笔记变全新 root 立刻入队；子笔记 parent 悬空；日志只有 id，历史永久不可达 | `core/frontmatter.ts:71-72`；`core/queue.ts:40` | 致命 |
| D3 | 半行追加（崩溃/断电） | `parseNdjson` 抛错，「只追加不改写」禁止修复 → 一次不干净退出锁死全库 | `core/log.ts:14` | 致命 |
| D4 | 无幂等键/无全局序号 | 重试、重复行、同步合并重复计分；同 `at` 并列时重放顺序不定；`assertOrdered` 只校验本批 | `core/journal.ts:82` | 致命 |
| D5 | 两个时钟 | `at`（epoch）与 `day`（本地日）无一致性校验 | `core/journal.ts`；`core/day.ts` | 重要 |
| D6 | 改名 | 树安全，但 0022 的同名子目录不跟随；排序按 path 会变序 | `core/queue.ts:44-48` | 重要 |
| D7 | 库根无护栏 | 向上直到根，祖先目录里任何空 `.WenHuo` 都会把整棵树认作库 | `core/scan.ts:27-39` | 重要 |
| D8 | 配置笔记自投罗网 | 配置放库根一篇 `.md` → 它变成条目进队列 | `SPEC.md`；`core/scan.ts:74` | 重要 |
| D9 | **换行被改 / 内容级损坏** | `splitNote` 把全文件 CRLF→LF 且丢 BOM，`upsertWh` 返回归一化全文 → 写一次状态就改掉整篇；正文以 `---` 开头且后文还有 `---` 时被当 frontmatter | `core/frontmatter.ts:14,16-18,137` | 致命 |
| D10 | 日期无校验 | `parseWh` 收任意字符串；`isEligible` 字符串比较；`readTopic` 遇非法日期直接抛 | `core/frontmatter.ts:54-96`；`core/queue.ts:41`；`core/schedule.ts:24` | 重要 |
| D11 | id 位宽 | 6 位十六进制：1000 个约 2.9% 碰撞，3000 个约 23.5% | `SPEC.md`；`core/tree.ts:16` | 重要 |
| D12 | 无写入层 | 全 `core/` 无 `appendFile`/`createNote`/id 生成器 | `core/*` | 重要 |

不变量方向对（先日志后投影），但没有写路径就没有不变量。目前所有不变量只存在于文档里。D1 是 Obsidian 同步的默认行为，D9 是 Windows 用户的默认状态，都不是理论风险。

## E. 过度设计 —— 有明确可砍清单

| 可砍 | 理由 | 证据 |
|---|---|---|
| `roleOf` + `Role` | 生产代码零调用，与 `categoryOf` 重复 | `core/types.ts:70` |
| `PriorityEvent`/`RetireEvent`/`ExtractEvent`/`PointEvent` | 0028 已判给人，是双写的成因，且无重放实现 | `core/journal.ts` |
| `parseHighlights`/`HighlightMark`/`stripMarks` | 零消费者 | `core/markers.ts:79,101` |
| `startOfDay`、`DEFAULT_PRIORITY`、`DEFAULT_A_FACTOR` | 无使用；`DEFAULT_PRIORITY` 被字面量 50 绕过 | `core/day.ts:42`；`core/types.ts:57,60` |
| `fileFor`/`groupByFile`/`serializeLog` | 无写入器 | `core/log.ts` |
| `QueueResult.deferred` | 只有测试读 | `core/queue.ts` |
| `WhMeta` 里角色无关的 9 个字段 | topic 带 `stability*`，item 带 `read` | `core/types.ts:13-35` |
| 命令 `wh priority`、`wh retire` | 0028 说由人在 Obsidian 属性面板改 | `SPEC.md`；ADR 0028 |
| `GradeEvent.elapsed` | 可由 `at − last` 推导，且无一致性校验 | `core/journal.ts` |

看不出问题的部分：`tree.ts` 的 `pathToRoot`/`promotionFor` 接口干净；`day.ts` 的 DST/闰日有测试兜底；`schedule.ts` 两条路径分离是正确抽象。0024/0009/0013 停留在「只有 ADR 不落代码」这个处理是对的——问题不在它们没实现，而在它们被标成 accepted 后仍留在 SPEC 的有效约束里。

## F. 施工顺序 —— project.ts 排第一是错的

1. **`core/project.ts` 现在不能写。** 它要编码的权属规则自相矛盾（B13），先写等于把硬币面定死。先决条件：定死权属 + 写序（先追加日志、后改 frontmatter）+ 日志加幂等键与全局序号 + 容忍末行半截。
2. **`wh grade` 现在不可实现。** 它要「刚复习的条目」，队列不落盘、模型里没有 session 承载。比 project.ts 更早的阻塞点：11 条命令里有 5 条缺「打开/选区/anchor/刚看过」的入参契约。
3. **更该先做的是零写入的端到端证明**：`wh init`、`wh queue`（纯读）、`wh doctor`（只读不变量）。三条零写入，正好把 A 段与 D1–D4 的失败模式当场暴露。

建议顺序：定权属+写序 → `init`/`queue`/`doctor` → 合并 `review`+`grade` 为一条交互命令（11→9）或显式加 `shown` 事件 → `project.ts` → `extract`/`cloze`。

顺手修：`package.json` 的 `bin` 指向不存在的 `./cli/main.ts`；`@types/node ^24` 与 `engines: node>=26` 不一致；ADR 0003 的 Biome 不在 devDeps。

测试覆盖的假象：无重放/rebuild 测试；无 scan 级重复 id；无同日重复读；无「写回保持 CRLF」；无日志半行恢复；无优先级继承；无 promotion 作用于 item 子节点；无 null-due 与有 due 的排序断言。更糟的是两处测试把错误行为固化了：`queue.test.ts:51` 对两个挖空断言 `item`，`markers.test.ts:5` 的 SAMPLE 含 c1+c2 并断言 2 条——与 `SPEC.md:46` 和 ADR 0027「一篇至多一个挖空」直接抵触。

## 如果只能改三件事

### 1. 钉死权属，杀掉双写
算法状态（last/due/reps/lapses/stability/stabilityFast/difficulty）只认日志；人的状态（priority/retired/parent/阅读点）只认 frontmatter。据此从 `core/journal.ts` 删除四个事件类型。写序固定为「先追加日志、后改 frontmatter」并写进 SPEC 硬规则。日志加 `seq` 全局序号与幂等键，`parseNdjson` 容忍末行半截。给 `core/tree.ts` 增加 `findDuplicates()`，让 `validateTree` 不再依赖会抛错的 `indexById`。

### 2. 恢复入口阀门，让 roleOf 不再看正文
把「没有 `wh:` 块立刻可读」翻转成「没有 `wh:` 块 = 已发现、未排程」。`isEligible` 不再对 `meta === null` 放行。新增 `wh add <笔记>`：生成 id、赋 `due = today`、`priority` 从父链实时派生。角色判定改为读显式状态而非数挖空；`parseClozes` 必须跳过代码围栏与行内代码。

### 3. 修内容级损坏与身份丢失
`upsertWh` 改为按行局部替换，只重写 `wh:` 那一段，保留原始 CRLF/CR/BOM/其余字节；`splitNote` 的归一化只用于解析视图，不回写。判定 frontmatter 时要求首行 `---` 且闭合 `---` 在合理范围内、块内容是 `key: value` 形状。`wh doctor` 报告孤儿 id 并提供重连候选。

## 评审者对作者自评的回应

F1–F10 全部同意，其中 F5（roleOf）与 F7（日志只有 id）方向正确。增量是：① `scan.ts:52-54` 把坏标记吞成 `clozes: []`，使 item 静默降级为 topic（自评未提）；② `validateTree` 因内部 `indexById` 抛错，恰好在 doctor 该诊断的那一例上崩溃；③ 0027 的「一篇一挖空」无校验且被测试反向固化；④ `QueueInput` 不含事件，导致 0014 机制①与 SPEC 硬规则 3「当日已发生事件现算」不可实现；⑤ `readTopic` 用投影（`due−last`）反推间隔再写日志，违反「日志是正本」；⑥ `grade`/`read`/`extract`/`cloze` 四条命令按现写法的入参不可实现；⑦ 6 位 id 碰撞概率量化；⑧ `splitNote` 的 CRLF 归一化与「正文以 `---` 开头」两处内容级损坏。自评的施工顺序（project.ts 先于 cli/）它不同意。
