# Obsidian 数据模型边界

调研日期 2026-11-29。只覆盖本仓库假设相关的行为；标「未确认」的没有一手证据。

## 结论先行

三行假设，两行不成立。

1. **「Obsidian 会原样保留 `wh:` 那一行」——只对一半。** 键与值语义上保留，未知键不丢、顺序不变；但面板里改任一属性会重写整个 frontmatter 块，注释、空行、引号、缩进写法全丢。`wh: 01234567` 还有被 YAML 读成数字的风险。
2. **「改名后 `来源：[[某文]]` 会自动更新」——不成立。** 只有 Obsidian 自己执行重命名时改链接；外部改名、同步、CLI 改名只表现为删除加新建，链接原样保留并断开。
3. **「除 wh 行外字节全等」——只在写完那一刻成立。** 保存、外部修改合并、格式化插件、同步冲突副本都会重写或复制文件。

`.WenHuo/` 不会被索引（以 `.` 开头的路径段不进索引），与 `.obsidian/` 共存无冲突。

## 逐条事实

**Frontmatter / Properties**

- frontmatter 从第一行 `---` 开始，到下一行恰好 `---` 结束；内容是 YAML，JSON 也能读，存回写 YAML。[SPEC §4](https://github.com/gordonbrander/obsidian-markdown/blob/main/SPEC.md)
- 属性类型按键名全库共享，不由单个文件的写法决定。[SPEC §4.1](https://github.com/gordonbrander/obsidian-markdown/blob/main/SPEC.md)
- 通过 API 或 Properties 面板改任一属性，整个块重写：注释、空行、引号、行内列表丢失，键顺序保留。[forum 69048](https://forum.obsidian.md/t/bug-using-the-properties-menu-deletes-yaml-comments-from-the-frontmatter/69048)
- 值里的 `[[链接]]` 必须加引号，否则被读成嵌套序列。[SPEC §4.2](https://github.com/gordonbrander/obsidian-markdown/blob/main/SPEC.md)
- 删光属性后 `---` 块是否整体消失：未确认。

**改名与链接**

- 外部改名等于删除加新建；链接更新器只在 Obsidian 自己的 `renameFile` 里跑。[omp-ui #751](https://github.com/LankfordAI/omp-ui/issues/751)
- 「自动更新内部链接」默认值未确认：帮助页暗示默认开，1.13.7 反编译读数指默认关。
- `[[a]]`→`[[b]]`，`[[a|别名]]` 保别名，`[[a#标题]]` 只换文件名，`![[a]]` 同规则；改标题文字不更新链接。[help/links](https://obsidian.md/help/links)
- `[[名]]` 按文件名解析，先同目录子树、再最短路径；同名文件歧义。[omp-ui #751](https://github.com/LankfordAI/omp-ui/issues/751)

**高亮**

- `==x==` 是行内标记，按 CommonMark 强调的分隔符算法解析；可含其他行内标记；围栏代码块与行内代码里不生效；表格单元格里生效。[SPEC §7.2](https://github.com/gordonbrander/obsidian-markdown/blob/main/SPEC.md)
- 同一段落内的软换行可以跨，跨空行不行；未闭合高亮是否延续到段尾未确认（第三方实测会）。[Macana](https://pocka.github.io/macana/en/Internals/Tests/Obsidian%20Flavored%20Markdown/Highlight%20extension/)

**同步与冲突**

- Obsidian Sync 默认自动合并（可能重复正文），或按设备设置生成 `名字 (Conflicted copy 设备 YYYYMMDDHHMM).md`。[help sync](https://obsidian.md/help/sync/troubleshoot)
- Syncthing 生成 `名字.sync-conflict-YYYYMMDD-HHMMSS-XXXXXXX.md`。[syncthing docs](https://docs.syncthing.net/users/syncing.html)
- iCloud 保留最新版本，其余进 `NSFileVersion`；磁盘上的冲突文件名未确认。
- git 冲突留下 `<<<<<<<`/`=======`/`>>>>>>>`，同一文件可能出现两条 `wh:`。
- 冲突副本是 `.md`，会被索引成额外笔记；两份 `wh:` 相同即一个 id 两个文件。

**插件与目录**

- Linter 可整块重排 YAML、按规则增删键；Templater、daily notes 会插入或追加内容。[Linter YAML 规则](https://platers.github.io/obsidian-linter/settings/yaml-rules/)
- 以 `.` 开头的路径段永不索引，也不在文件树显示。[forum 1622](https://forum.obsidian.md/t/markdown-files-and-folders-with-leading-dots-are-not-visible/1622)
- 排除规则只影响搜索与图谱，不影响链接解析。[omp-ui #751](https://github.com/LankfordAI/omp-ui/issues/751)

## 我们的假设风险表

| 假设 | 风险 | 缓解 |
| --- | --- | --- |
| `wh:` 行被原样保留 | 面板一编辑整块重写，引号与行尾写法变，写入成全文件 diff | 只按语义读 `wh`；提醒用户别在面板里编辑这一篇 |
| id 写成裸标量安全 | 全数字或前导零 id 被 YAML 读成数字，回写时可能变值 | 写入加引号；扫描兼容数字；`wh doctor` 校验 |
| `来源：[[某文]]` 跟随改名 | 外部改名与同步不改链接，切片断链；同名文件解析到别处 | 正文已有副本，断链只影响导航；改用唯一路径 |
| 除 wh 行外字节全等 | Obsidian 保存、合并、插件、冲突副本都改字节 | 只把保证限定为「我们的写入」；重放以 id 为准 |
| `.WenHuo/` 与 vault 共存 | 用户装显示点目录的插件 | 成立，无需处理 |
| `==` 只出现在正文 | 行内代码与转义里的 `==` 被误切 | 解析排除行内代码；表格内保留 |

## 来源

- Obsidian 帮助：[/help/links](https://obsidian.md/help/links)、[/help/properties](https://obsidian.md/help/properties)、[/help/sync/troubleshoot](https://obsidian.md/help/sync/troubleshoot)、[/help/data-storage](https://obsidian.md/help/data-storage)
- 磁盘契约取证（反编译 1.13.7）：[omp-ui #751](https://github.com/LankfordAI/omp-ui/issues/751)
- 非官方 Markdown 规范：[SPEC.md](https://github.com/gordonbrander/obsidian-markdown/blob/main/SPEC.md)
- 高亮实测：[Macana](https://pocka.github.io/macana/en/Internals/Tests/Obsidian%20Flavored%20Markdown/Highlight%20extension/)
- 论坛：[69048](https://forum.obsidian.md/t/bug-using-the-properties-menu-deletes-yaml-comments-from-the-frontmatter/69048)、[1622](https://forum.obsidian.md/t/markdown-files-and-folders-with-leading-dots-are-not-visible/1622)
- [Linter YAML 规则](https://platers.github.io/obsidian-linter/settings/yaml-rules/)、[Syncthing 冲突文件](https://docs.syncthing.net/users/syncing.html)
