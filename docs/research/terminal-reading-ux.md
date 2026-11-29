# 终端阅读呈现调研

## 结论先行

1. 用 `marked` 解析、自己写渲染器（约 300 行）：表格按列宽排、代码块单色、`==高亮==` 转反显，宽度统一走 `string-width`。
2. 不引 glow/bat/mdcat 外部进程，也不上全屏 TUI 框架。
3. 分页与回看交给终端 scrollback；程序只负责一键推进和阅读点。

## 候选与代价

| 方案 | 依赖 | 表格 | 代码块 | 图片 | 中文对齐 | 代价 |
| --- | --- | --- | --- | --- | --- | --- |
| glow（glamour） | Go 二进制 | 支持，box-drawing | chroma 高亮 | 否 | 部分（runewidth） | 只能当子进程，交互与样式不可控 |
| bat | Rust 二进制 | 不渲染 | 语法高亮 | 否 | 不处理 | 根本不解析 Markdown |
| frogmouth | Python/Textual | 支持 | 高亮 | 否 | 部分 | 全屏浏览器，无法当库 |
| mdcat | Rust 二进制 | 支持 | syntect 高亮 | kitty/iTerm2/sixel，否则盲文 | 部分 | 外部进程；图片取决于终端协议 |
| rich-cli | Python/rich | 支持 | 高亮 | 否 | 部分 | Python 依赖重 |
| marked-terminal | marked + cli-table3 + cli-highlight | 支持 | 高亮 | 否 | 部分 | 排版固定，样式难细调；周下载约 1200 万，维护中 |
| markdansi | chalk 等 | 支持 | 基础着色 | 否 | 未验证 | 2025 年新库，生态小 |
| 自写渲染器 | marked + string-width | 自排 | 单色或 cli-highlight | 不做 | 可控 | 约 300 行自己维护 |

Node 侧没有「glow 等价物」可当库调；`marked-terminal` 与 `markdansi` 是仅有的两个在维护的现成轮子，前者太重、样式收不紧，后者太新。`cli-highlight` 把 highlight.js 结果转 ANSI，`shiki` 的 `codeToANSI` 质量更高但要异步加载语法包。

CJK 真正的坑不是「汉字宽 2」：East Asian Width 里 `A`（歧义）字符、emoji ZWJ 序列、组合附加符、变体选择符、tab 与已含 ANSI 的字符串都会让 `str.length` 算错。`string-width` 9 已按字素簇（`Intl.Segmenter`）计算并剥离 ANSI，内部用 `get-east-asian-width`；歧义宽度默认按窄，要与终端设置对齐，tab 被忽略。直接用 `eastasianwidth` 还得自己处理字素簇，不建议。

## 键位循环的最小实现

```js
// keys.mjs —— node keys.mjs；TTY 下逐条推进，管道下退化为纯文本
import readline from 'node:readline';
import { stdin, stdout } from 'node:process';

const items = ['第一条正文……', '第二条正文……']; // wh read 交给渲染器的待读条目
const tty = stdin.isTTY && stdout.isTTY && process.env.TERM !== 'dumb';

if (!tty) { // 管道 / 重定向：不 raw、不提示、不带 ANSI
  for (const s of items) stdout.write(s + '\n\n');
  process.exit(0);
}

let i = 0;
const show = () => stdout.write(`\n${items[i]}\n\n空格 下一条 · b 上一条 · q 退出\n`);
readline.emitKeypressEvents(stdin);
stdin.setRawMode(true);
stdin.resume();
stdin.on('keypress', (str, key) => {
  if ((key.ctrl && key.name === 'c') || key.name === 'q' || key.name === 'escape') {
    stdin.setRawMode(false);
    stdin.pause();
    stdout.write('\n');
    process.exit(0);
  }
  if (['space', 'return', 'right', 'down', 'j'].includes(key.name) && i < items.length - 1) { i++; show(); }
  if (['b', 'left', 'up', 'k'].includes(key.name) && i > 0) { i--; show(); }
  if (key.name === 'o') stdout.write('打开原文件……\n');
});
show();
```

管道退化靠一行判断：`!stdin.isTTY || !stdout.isTTY` 时不进 raw mode，逐条 `write` 后退出。这样 `wh read > out.txt`、`wh read | less` 只拿到无 ANSI 的正文，脚本与测试都不受影响；`NO_COLOR` 只关颜色，不关折行。

键位照 SuperMemo 的「一个动作推进」：空格/Enter 下一条，b 回退，其余键可选。推进后写阅读点（原文锚点，不写行号）。

**分页与滚动位置**：程序不接管。每条读完直接追加输出，历史留在终端 scrollback，回滚、搜索、复制都用终端自己的。跨会话的「读到哪」是领域状态，写阅读点；scrollback 只负责本次会话的回看。不开 alternate screen，不内置 pager。

## 现在不做

1. **内联图片**：Windows Terminal 仍未支持 kitty 图形协议（#8389 开着），sixel 要 1.22+ 且 Node 侧得自己编码；图片先显示 `![[…]]` 路径。
2. **自建分页器、滚动偏移、alternate screen**：与 scrollback 重复，还破坏复制粘贴与鼠标回滚。
3. **全屏 TUI 框架与宽表重排**：宽表先截断并给出提示，不做多行单元格与合并。

## 来源

- glow / glamour：<https://github.com/charmbracelet/glow>、<https://github.com/charmbracelet/glamour>（`ansi/table.go`）
- bat：<https://github.com/sharkdp/bat>
- frogmouth：<https://github.com/Textualize/frogmouth>
- mdcat：<https://github.com/swsnr/mdcat>、<https://docs.rs/mdcat/latest/mdcat/args/enum.ImageProtocolChoice.html>
- rich-cli：<https://github.com/Textualize/rich-cli>
- marked-terminal：<https://www.npmjs.com/package/marked-terminal>
- markdansi：<https://github.com/steipete/Markdansi>
- string-width：<https://github.com/sindresorhus/string-width>、<https://www.npmjs.com/package/get-east-asian-width>
- cli-highlight：<https://github.com/chalk/cli-highlight>；shiki CLI：<https://shiki.style/packages/cli>
- Node readline keypress：<https://nodejs.org/api/readline.html#readlineemitkeypresseventsstream-interface>
- Windows Terminal 图像协议：<https://github.com/microsoft/terminal/issues/8389>、<https://github.com/microsoft/terminal/pull/20872>
