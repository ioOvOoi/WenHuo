# 过载只把到期日往后挪

- Status: accepted
- Date: 2026-12-10

积压用推迟处理，仍遵守 ADR 0033：只追加 `postpone`，不加记忆，不记欠账，不能把到期日往前拉。

- `wh auto-postpone [--below N] [--days D] [--yes]` 只动**昨天及更早**仍压着、而且优先级数字大于等于 N 的条目。默认 N 是 50、D 是 1。今天队列里排得下的不动，今天才到期的不动，还没排期的不动。数字更小（更先读）的，即使没排进今天的配额，也留在原处，明天仍排在前面。
- `wh later` 带 `--path`、`--below`、`--strand`、`--tier`、`--due`、`--leech` 任一个时，是按范围批量推迟。今天队列里的留下。`--strand`、`--tier`、`--due`、`--leech` 用来接 `wh browse` 筛出来的那一批。
- `wh mercy --days N [--yes]` 把已经到期、又不在今天队列里的条目，均匀铺到从明天起的 N 天。

同一天里，一个 id 只推迟一次。自动推迟和铺开都跳过今天已经有 `postpone` 的 id，避免两条命令叠着写。

这三条默认只列出将要推迟的路径，不写流水，也不改笔记。人读输出末尾是「加 --yes 才写入。」`--json` 里 `written` 为 false，`dryRun` 为 true。加 `--yes` 才追加 `postpone`，此时 `written` 为 true，`dryRun` 为 false。`--dry-run` 与默认相同，仍是只列出。`--yes` 和 `--dry-run` 不能一起用。单篇 `wh later [天数]` 不在这条防呆里，它仍直接写入。
