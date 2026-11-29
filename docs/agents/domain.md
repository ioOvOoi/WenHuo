# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in. Many early ADRs are marked superseded; check `Status` before relying on one.
- **`docs/research/`**: primitives the design was derived from, with sources. Read `incremental-reading-principles.md` before touching scheduling or the topic/item split.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront.

## File structure

Single-context repo:

```
/
├── AGENTS.md
├── GLOSSARY.md
├── SPEC.md
├── core/                 领域逻辑，纯函数
├── cli/                  命令行入口
├── docs/
│   ├── adr/              决策记录，一份一段
│   ├── agents/           这份配置
│   └── research/         调研存档
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids — for example 切片 is not 剪藏, 了结 is not 删除, 条目 is not 元素.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0028 (log is truth, frontmatter is projection), but worth reopening because…_
