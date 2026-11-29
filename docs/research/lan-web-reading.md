# 局域网手机阅读：形态选型与落地

## 结论先行
选「一个 `node:http` 服务端渲染的小服务」：约 300 行 TypeScript 加 12KB CSS，无构建步骤、无客户端框架。
不选静态导出：阅读状态写不回，队列不能即时变；不选 PWA：明文 HTTP 下 Service Worker 注册不了。
服务只绑局域网地址，启动时打印 `http://<ip>:<port>` 与二维码。

## 三种形态对比

| 形态 | 要写的代码 | 构建 | 离线 | 手机体验 | 代价 |
|---|---|---|---|---|---|
| 静态导出 + 任意静态服务器 | 导出器 ~150 行 + 静态服务 ~50 行 | 有，每次状态变化重跑 | 否 | 首屏最快；标记读完要等下一次导出 | 状态写不回；导出与读取两套逻辑 |
| `node:http` 服务端渲染 | 路由 + 模板 + 渲染 ~300 行 | 无 | 否 | 原生滚动、系统字号、跟随暗色；点一下即写回 | 常驻进程与端口；要自己防跨站写 |
| PWA | 再加 `manifest` 与 `sw.js` ~50 行、图标 | 无 | 仅 HTTPS 下可 | 可装主屏；iOS 只能从分享菜单手动添加 | 明文 HTTP 不是安全上下文，SW 不可注册；要自签证书并让手机装根证书 |

Hono 7KB gzip，Fastify 133KB gzip（15 个依赖），`node:http` 零依赖。这几条路由不值得引框架。

## 渲染链

| 包 | 体积（min / gzip） | GFM |
|---|---|---|
| markdown-it 14.1 | 101KB / 43KB，6 依赖 | 表格、删除线内建；任务列表加 `markdown-it-task-lists`（1KB），脚注加 `markdown-it-footnote`（2KB） |
| marked 15 | 38KB / 11KB，零依赖 | 表格与任务列表有，**没有脚注** |
| remark + gfm + rehype + stringify | 四段相加 41KB gzip（含重复依赖），整链约 50KB | 全都有 |

选 **markdown-it**：一个包加两个小插件，链路最短。默认放行原始 HTML，必须 `html: false`；remark 为拼字符串付 AST 的钱，不值。

- **高亮**：shiki 全量 6.4MB（1.2MB gzip），web 子集 3.8MB（695KB gzip），本体也要 190KB（60KB gzip）外加 Oniguruma wasm；highlight.js 全量 934KB（298KB gzip），常用子集约 100KB。选 **highlight.js**：一个主题 CSS 就够，服务端跑完客户端只收 HTML。
- **KaTeX**：JS 75KB gzip、CSS 23KB、字体 60 个文件共 1.05MB。服务端渲染后客户端只付 CSS 与用到的字体。第一阶段不做，公式按原文显示。

## 读的交互与手机约束

- 版式：正文 17–19px、`max-width: 34em`、`line-height: 1.7`；暗色交给 `prefers-color-scheme`。
- 滚动记忆：`history.scrollRestoration = 'manual'`，进入时按已有「阅读点」的原文锚点滚回；离开时把视口顶部段落文字 POST 回去，复用现成的阅读点。
- 图片：`loading="lazy"` 加 `decoding="async"`，写死宽高比防跳动。用 `100dvh`，不用 `100vh`；`viewport-fit=cover` 配 `env(safe-area-inset-*)`；输入框字号小于 16px 会被 iOS 自动放大。
- 最小集：翻下一篇 = GET；标记读完 = POST 后 303 跳到下一篇；加高亮 = 选区文字 POST；进度心跳 = `sendBeacon`。GET 一律不改状态，浏览器预取与预渲染会替用户点链接。

## 局域网落地细节

- **绑定**：`listen(port, '192.168.x.y')` 只在该网卡可达；`0.0.0.0` 会连 VPN、虚拟网卡、公用网络一起暴露。默认绑具体 Wi-Fi 地址，`--host 0.0.0.0` 作显式开关。
- **防火墙**：首次监听非回环端口，Windows 弹一次允许对话框；只勾「专用网络」。只绑 `127.0.0.1` 不弹。
- **mDNS**：Windows 10 1703 起自带 mDNS 解析，但只做客户端、不广播；要 `xxx.local` 得再跑一个 responder。Android 的 `.local` 解析经常失败，iOS 正常。不承诺 `.local`，启动打印 IP 与二维码。
- **无鉴权风险**：同网段任何设备（访客、IoT、被控终端）都能读整个库并改状态；恶意网页还能向局域网 IP 发跨站表单 POST，无预检。最低防线：校验 `Origin` 与 `Sec-Fetch-Site`，URL 带启动时生成的一次性 token，写操作只收 POST。

## 为什么不学 Quartz

Quartz 一页 HTML 850KB、`postscript.js` 618KB，移动端 PageSpeed 34；它假设「一篇一个永久链接、整站重建」，与按次派生的「今天读什么」相反。Obsidian Publish 是托管服务，内容要出本机。

## 明确不做

1. 不做账号与登录：单人局域网，一次性 token 足够。
2. 不做前端框架与打包器：页面就是模板字符串。
3. 不做离线缓存与安装到桌面：明文 HTTP 下 Service Worker 不可用，收益为零。

## 来源

- markdown-it / marked / remark 体积：<https://bundlephobia.com/package/markdown-it@14.1.0>、<https://bundlephobia.com/package/marked@15.0.7>、<https://bundlephobia.com/package/remark-parse@11.0.0>
- markdown-it 脚注插件：<https://github.com/markdown-it/markdown-it-footnote>
- remark-gfm 能力说明：<https://github.com/remarkjs/remark-gfm>
- Shiki 打包体积：<https://shiki.style/guide/bundles>
- KaTeX 文件体积：<https://data.jsdelivr.com/v1/packages/npm/katex@0.16.21>
- Service Worker 需要安全上下文：<https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API>
- iOS PWA 只能手动添加：<https://web.dev/learn/pwa/installation>
- 滚动恢复：<https://developer.mozilla.org/en-US/docs/Web/API/History/scrollRestoration>
- Windows mDNS 支持：<https://techcommunity.microsoft.com/blog/networkingblog/mdns-in-the-enterprise/3275777>
- Windows 防火墙规则：<https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/rules>
- Android `.local` 解析：<https://android.stackexchange.com/questions/49188/how-to-get-mdns-working-for-chrome-on-android>
- Quartz 单页体积：<https://github.com/jackyzha0/quartz/issues/1607>、<https://vxlabs.com/2024/11/23/speed-up-obsidian-quartz-page-loads/>
- Obsidian Publish：<https://obsidian.md/publish>
