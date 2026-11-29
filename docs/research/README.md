# 文献库

这是文火的外部调研存档。每份文档只记**外部事实与出处**，不谈我们的实现选择；「对我们意味着什么」是编辑加的判断，写在每篇末尾。

抓取日期统一为 2026-11-29。链接失效时以存档正文为准。

## 怎么读

先读 `incremental-reading-principles.md`（原理与原始出处），再按你当下要定的事挑一份。每篇都不长，最长 6KB。

| 文档 | 回答什么问题 | 一句话结论 | 影响哪个决定 |
| --- | --- | --- | --- |
| `incremental-reading-principles.md` | 渐进阅读的原始原则是什么 | 漏斗：文章 → 摘录 → 挖空 → 记住；topic 只读，item 才考 | 阶段 1 只做 topic |
| `daily-flow-supermemo-anki.md` | 两家一天到底怎么过、按几次键 | 一屏一个元素，一个键推进；Done 与 Dismiss 是两件事 | 命令面、了结语义 |
| `scheduling-and-intervals.md` | topic 的间隔与稀释怎么算 | 下一间隔 = 当前 × A-Factor；A 越小越常出现；只读材料没有 FSRS | A-Factor 默认值、推迟语义 |
| `ir-tools-ux.md` | Markdown 里的渐进阅读别人做成什么样 | 一条交错队列 + 一个动作推进 + 新摘录次日出现 | 队列形态 |
| `later-reader-products.md` | 稍后读与复习怎么接起来 | 高亮本身就是入队；次日由配额挑出 | `==高亮==` 即切片 |
| `obsidian-data-model.md` | Obsidian 会怎样改动我们写的那一行 | 面板一改整块重写；全数字 id 会被读成数字；外部改名不更新链接 | `wh:` 必须加引号 |
| `terminal-reading-ux.md` | 终端里怎么把 Markdown 读得不难受 | 用 `marked` + 自写约 300 行；管道下退化为纯文本 | `wh read` 的呈现 |
| `neovim-reading-stack.md` | Neovim 里该装什么 | 只装 `markview.nvim`；读写全交 `wh` | 阶段 2 |
| `lan-web-reading.md` | 手机上读该用什么 | `node:http` 服务端渲染约 300 行，无构建 | 阶段 4 |

## 已经改变了决定的四条

1. **`wh:` 的值必须加引号**（`obsidian-data-model.md`）。全数字的 id 会被 YAML 读成数字，Obsidian 回写时可能改值。已改代码与测试。
2. **A-Factor 2.0 在一年后会产生 90–120 次到期/天**（`scheduling-and-intervals.md`，N=10 时）。这不是错误，是「到期 ≠ 今天必须读」——靠优先级与配额顺延，但说明推迟（postpone）不是可选功能。
3. **Done 与 Dismiss 是两个动作**（`daily-flow-supermemo-anki.md`）。我们的「了结」只等于 Dismiss；删正文不该由工具做。
4. **新切片次日才入队**（`ir-tools-ux.md`，两家插件都这么做）。当天切完当天再读一遍是自我膨胀。

## 待读清单

还没写进存档、但值得读的原始材料。按主题分组，链接都是原文。

**渐进阅读与记忆**

- SuperMemo 帮助：<https://help18.supermemo.org/element-parameters-57.html>（A-Factor 与间隔）
- Postpone 的机制：<https://help18.supermemo.org/postpone-6.html>
- SM-2 原始描述：<https://super-memory.com/english/ol/sm2.htm>
- 二十条知识表述规则：<https://super-memory.com/articles/20rules.htm>
- 主动回忆的元分析：Rowland 2014, <https://doi.org/10.1037/a0037559>
- 间隔效应的元分析：Cepeda 2006, <https://doi.org/10.1037/0033-2909.132.3.354>
- 重读对说明文可能无益：<https://doi.org/10.1002/acp.1388>

**调度算法**

- ts-fsrs FSRS-6 指南：<https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-6>
- ts-fsrs FSRS-7 指南：<https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-7>
- Anki 的 FSRS 问答：<https://docs.ankiweb.net/faqs/frequently-asked-questions-about-fsrs>
- FSRS 基准与自训练收益：<https://github.com/open-spaced-repetition/srs-benchmark>

**阅读器与工具**

- Readwise Reader 的工作流：<https://readwise.io/read>
- Mochi 的两键复习：<https://mochi.cards/>
- RemNote 的笔记即卡片：<https://www.remnote.com/>
- Polar 的 pagemark 语义：<https://getpolarized.io/>
- Omnivore 的存档（已关停，作反面参考）：<https://omnivore.app/>

**Obsidian 与 Markdown**

- 非官方 Obsidian Markdown 规范：<https://github.com/gordonbrander/obsidian-markdown/blob/main/SPEC.md>
- 属性面板重写 frontmatter 的实测：<https://forum.obsidian.md/t/69048>
- 链接解析与改名：<https://obsidian.md/help/links>
- Sync 冲突副本命名：<https://obsidian.md/help/sync/troubleshoot>
- Syncthing 冲突文件：<https://docs.syncthing.net/users/syncing.html>
- 点开头目录不被索引：<https://forum.obsidian.md/t/1622>

**终端与 Neovim**

- glow / glamour：<https://github.com/charmbracelet/glow>
- markview.nvim：<https://github.com/OXY2DEV/markview.nvim>
- render-markdown.nvim：<https://github.com/MeanderingProgrammer/render-markdown.nvim>
- md-render.nvim：<https://github.com/xingwudao/md-render.nvim>
- obsidian.nvim：<https://github.com/epwalsh/obsidian.nvim>
- Node readline keypress：<https://nodejs.org/api/readline.html>
- Windows Terminal 图形协议：<https://github.com/microsoft/terminal/issues/8389>
- `string-width` 与东亚宽度：<https://github.com/sindresorhus/string-width>

**网页渲染**

- markdown-it：<https://github.com/markdown-it/markdown-it>
- markdown-it 的 GFM 与体积：<https://www.npmjs.com/package/markdown-it>
- highlight.js：<https://highlightjs.org/>
- KaTeX 的字体成本：<https://katex.org/docs/font.html>
