/**
 * 参数解析与分发。人的默认输出在 stdout，错误在 stderr，失败退出码非零。
 */

import {
  commandCard,
  commandCut,
  commandDoctor,
  commandDone,
  commandExtract,
  commandFlip,
  commandGrade,
  commandInit,
  commandLater,
  commandNext,
  commandPoint,
  commandPriority,
  commandQueue,
  commandOcclude,
  commandRead,
  commandRetire,
  commandReview,
  commandScan,
  commandStrand,
  commandTriage,
  commandBox,
} from "./commands.ts";
import {
  commandAutoPostpone,
  commandBrowse,
  commandDraw,
  commandForget,
  commandMark,
  commandMercy,
  commandOrigin,
  commandPostponeBatch,
  commandRemember,
  commandStats,
  commandSubset,
  commandTree,
} from "./more.ts";
import { out, raw, setJsonMode } from "./render.ts";
import { CliError } from "./store.ts";

const HELP = `文火 wh —— 把一本 Markdown 库变成一条可读完的队列

一天怎么过：
  wh                                看今日队列
  wh next                           下一条：文章按 FSRS 读，到期卡片先遮住答案
  wh cut                            把刚读那篇里的 ==高亮== 切成切片
  wh later [天数]                   把刚读那篇推迟（默认 1 天）
  wh done                           了结刚读那篇

挖空与复习：
  wh card [笔记]                    把这篇里的 {{cN::答案}} 收成卡片（一个动作）
  wh review [笔记]                  出示一张到期卡片，答案先遮住
  wh flip                           揭开刚读或刚复习的那篇的答案
  wh grade <again|hard|good|easy>   给刚揭开的卡片打分

遮挡、线、分诊：
  wh box <图片> <cN> <x> <y> <w> <h>  在图片旁边的 json 里记下一块框（百分比）
  wh occlude <图片>                    按框收成卡片，调度与挖空相同
  wh scan                              有图没 json、有 json 没图
  wh strand <名字> [--quota N] [笔记]  声明线的每日配额，或把文章/切片放进线
  wh strand --off <笔记>               移出线，历史保留
  wh triage <now|today|week|later|drop> <笔记>
                                       只改什么时候可读，不改正文

指定某一篇：
  wh read <笔记>                    读指定一篇
  wh point <笔记>                  记阅读点（--at <行号> 记在指定行之前）
  wh extract <笔记>                 切指定一篇的高亮
  wh priority <笔记|目录> <0-100>    改优先级；目录形式默认只报不写
  wh retire <笔记>                  了结指定一篇

过载、子集、回源：
  wh auto-postpone [--below N] [--days D] [--dry-run] [--yes]
                                    默认只列出昨天及更早、且优先级数字大于等于 N 的积压。加 --yes 才写入
  wh mercy --days N [--dry-run] [--yes]
                                    默认只列出将要铺开的积压。加 --yes 才写入。今天已推迟过的不再动
  wh later --path <前缀> [--below N] [--strand 名] [--tier 档] [--due] [--leech] [--days D] [--dry-run] [--yes]
                                    带这些选项时是批量推迟：默认只列出，加 --yes 才写入。单篇 wh later [天数] 仍直接写
  wh subset --path <前缀> | --parent <笔记> | --search <词> [--mode outstanding|all]
  wh subset --clear                 退出子集。wh next 只从当前子集取
  wh browse [--due] [--leech] [--strand 名] [--tier 档]
  wh tree                           按父关系看只读的树
  wh stats                          今日到期、完成、顽固、线配额
  wh origin [笔记]                  从卡片或切片回到父笔记的那一行
  wh forget <笔记>                  清掉记忆，排到同优先级末尾
  wh remember <笔记>                把了结或丢弃的召回队列，id 不变
  wh mark <笔记> --text <选区>      把选区包成 ==高亮== 再摘录
  wh draw <图片> [--html-only]      本机画框，写回图片旁的 json

看清库的状态：
  wh init                           建 .WenHuo 与两个空流水
  wh queue [--limit N]              今日队列（等同 wh）
  wh doctor                         体检：重复 id、缺父、环、孤儿 id、坏行

通用选项：
  --json        机器读的输出，字段名与 core 类型同名
  --root <目录> 指定库根，默认从当前目录向上找
  --one         extract 只切第一处还没切过的高亮
  --dry-run     extract 只报将要切什么，不写盘、不认领。批量推迟同样只列出
  --yes         priority 的目录形式，以及三条批量推迟，真写入
`;

interface Parsed {
  readonly command: string;
  readonly positional: string[];
  readonly flags: Map<string, string | true>;
}

function parse(argv: readonly string[]): Parsed {
  const command = argv[0] ?? "queue";
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  const start = argv.length === 0 ? 0 : 1;
  for (let i = start; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const name = arg.slice(2);
    if (
      name === "json" ||
      name === "help" ||
      name === "one" ||
      name === "dry-run" ||
      name === "yes" ||
      name === "off" ||
      name === "clear" ||
      name === "html-only" ||
      name === "due" ||
      name === "leech"
    ) {
      flags.set(name, true);
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new CliError(`选项 --${name} 需要一个值。`);
    }
    flags.set(name, value);
    i++;
  }
  return { command, positional, flags };
}

function rootFlag(parsed: Parsed): string | undefined {
  const value = parsed.flags.get("root");
  return typeof value === "string" ? value : undefined;
}

function rootOptions(parsed: Parsed): { root?: string } {
  const value = rootFlag(parsed);
  return value === undefined ? {} : { root: value };
}

function str(
  parsed: Parsed,
  name: string
): Record<string, string> {
  const value = parsed.flags.get(name);
  return typeof value === "string" ? { [name]: value } : {};
}

function num(parsed: Parsed, name: string): Record<string, number> {
  const value = parsed.flags.get(name);
  if (typeof value !== "string") return {};
  const parsedNumber = Number(value);
  if (!Number.isFinite(parsedNumber)) {
    throw new CliError(`--${name} 需要一个数字。`);
  }
  return { [name]: parsedNumber };
}

function need(parsed: Parsed, index: number, hint: string): string {
  const value = parsed.positional[index];
  if (value === undefined) throw new CliError(`缺少参数：${hint}`);
  return value;
}

type CommandHandler = (cwd: string, parsed: Parsed) => Promise<number>;

/** 分发表。键集合必须等于 cli/contract.ts 的 COMMANDS（ADR 0039）。 */
export const DISPATCH: Record<string, CommandHandler> = {
  next: (cwd, parsed) => commandNext(cwd, rootOptions(parsed)),
  cut: (cwd, parsed) => commandCut(cwd, rootOptions(parsed)),
  done: (cwd, parsed) => commandDone(cwd, rootOptions(parsed)),
  later: (cwd, parsed) => {
    const batch =
      parsed.flags.has("path") ||
      parsed.flags.has("below") ||
      parsed.flags.has("strand") ||
      parsed.flags.has("tier") ||
      parsed.flags.has("due") ||
      parsed.flags.has("leech");
    if (batch) {
      const rawDays = parsed.positional[0];
      const fromPositional =
        rawDays === undefined ? undefined : Number(rawDays);
      return commandPostponeBatch(cwd, {
        ...rootOptions(parsed),
        ...str(parsed, "path"),
        ...num(parsed, "below"),
        ...num(parsed, "days"),
        ...str(parsed, "strand"),
        ...str(parsed, "tier"),
        ...(parsed.flags.has("due") ? { due: true } : {}),
        ...(parsed.flags.has("leech") ? { leech: true } : {}),
        ...(parsed.flags.has("dry-run") ? { dryRun: true } : {}),
        ...(parsed.flags.has("yes") ? { yes: true } : {}),
        ...(fromPositional !== undefined && Number.isFinite(fromPositional)
          ? { days: fromPositional }
          : {}),
      });
    }
    const rawDays = parsed.positional[0];
    const days = rawDays === undefined ? 1 : Number(rawDays);
    if (!Number.isFinite(days))
      throw new CliError("推后的天数必须是一个数字。");
    return commandLater(cwd, days, rootOptions(parsed));
  },
  init: (cwd, parsed) => commandInit(cwd, rootOptions(parsed)),
  queue: (cwd, parsed) => {
    const limitRaw = parsed.flags.get("limit");
    const limit = typeof limitRaw === "string" ? Number(limitRaw) : undefined;
    if (limit !== undefined && (!Number.isFinite(limit) || limit <= 0)) {
      throw new CliError("--limit 需要一个正整数。");
    }
    return commandQueue(cwd, {
      ...rootOptions(parsed),
      ...(limit === undefined ? {} : { limit }),
    });
  },
  doctor: (cwd, parsed) => commandDoctor(cwd, rootOptions(parsed)),
  read: (cwd, parsed) =>
    commandRead(cwd, need(parsed, 0, "笔记路径"), rootOptions(parsed)),
  point: (cwd, parsed) => {
    if (parsed.positional.length > 1) {
      throw new CliError(
        "wh point 只收笔记路径。阅读点是正文里单独一行注释，不再收原文。"
      );
    }
    const atRaw = parsed.flags.get("at");
    const at = typeof atRaw === "string" ? Number(atRaw) : undefined;
    if (at !== undefined && (!Number.isInteger(at) || at < 1)) {
      throw new CliError("--at 需要一个从 1 开始的行号。");
    }
    return commandPoint(cwd, need(parsed, 0, "笔记路径"), {
      ...(at === undefined ? {} : { at }),
      ...rootOptions(parsed),
    });
  },
  extract: (cwd, parsed) =>
    commandExtract(cwd, need(parsed, 0, "笔记路径"), {
      ...(parsed.flags.has("one") ? { one: true } : {}),
      ...(parsed.flags.has("dry-run") ? { dryRun: true } : {}),
      ...rootOptions(parsed),
    }),
  priority: (cwd, parsed) => {
    const raw = need(parsed, 1, "0 到 100 的整数");
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new CliError("优先级必须是一个数字。");
    return commandPriority(cwd, need(parsed, 0, "笔记路径或目录"), value, {
      ...(parsed.flags.has("yes") ? { yes: true } : {}),
      ...rootOptions(parsed),
    });
  },
  retire: (cwd, parsed) =>
    commandRetire(cwd, need(parsed, 0, "笔记路径"), rootOptions(parsed)),
  card: (cwd, parsed) =>
    commandCard(cwd, parsed.positional[0], rootOptions(parsed)),
  review: (cwd, parsed) =>
    commandReview(cwd, parsed.positional[0], rootOptions(parsed)),
  flip: (cwd, parsed) => commandFlip(cwd, rootOptions(parsed)),
  grade: (cwd, parsed) =>
    commandGrade(
      cwd,
      need(parsed, 0, "again、hard、good 或 easy"),
      rootOptions(parsed)
    ),
  box: (cwd, parsed) =>
    commandBox(
      cwd,
      need(parsed, 0, "图片路径"),
      need(parsed, 1, "遮挡编号，如 c1"),
      parsed.positional.slice(2),
      rootOptions(parsed)
    ),
  occlude: (cwd, parsed) =>
    commandOcclude(cwd, need(parsed, 0, "图片路径"), rootOptions(parsed)),
  scan: (cwd, parsed) => commandScan(cwd, rootOptions(parsed)),
  strand: (cwd, parsed) => {
    if (parsed.flags.has("off")) {
      return commandStrand(cwd, undefined, undefined, {
        off: need(parsed, 0, "笔记路径"),
        ...rootOptions(parsed),
      });
    }
    const quotaRaw = parsed.flags.get("quota");
    const quota = typeof quotaRaw === "string" ? Number(quotaRaw) : undefined;
    if (quota !== undefined && (!Number.isFinite(quota) || quota < 1)) {
      throw new CliError("线的配额至少是 1。");
    }
    return commandStrand(
      cwd,
      need(parsed, 0, "线的名字"),
      parsed.positional[1],
      {
        ...(quota === undefined ? {} : { quota }),
        ...rootOptions(parsed),
      }
    );
  },
  triage: (cwd, parsed) =>
    commandTriage(
      cwd,
      need(parsed, 0, "now、today、week、later 或 drop"),
      need(parsed, 1, "笔记路径"),
      rootOptions(parsed)
    ),
  "auto-postpone": (cwd, parsed) =>
    commandAutoPostpone(cwd, {
      ...rootOptions(parsed),
      ...num(parsed, "below"),
      ...num(parsed, "days"),
      ...(parsed.flags.has("dry-run") ? { dryRun: true } : {}),
      ...(parsed.flags.has("yes") ? { yes: true } : {}),
    }),
  mercy: (cwd, parsed) =>
    commandMercy(cwd, {
      ...rootOptions(parsed),
      ...num(parsed, "days"),
      ...(parsed.flags.has("dry-run") ? { dryRun: true } : {}),
      ...(parsed.flags.has("yes") ? { yes: true } : {}),
    }),
  subset: (cwd, parsed) =>
    commandSubset(cwd, {
      ...rootOptions(parsed),
      ...str(parsed, "path"),
      ...str(parsed, "parent"),
      ...str(parsed, "search"),
      ...str(parsed, "mode"),
      ...(parsed.flags.has("clear") ? { clear: true } : {}),
    }),
  browse: (cwd, parsed) =>
    commandBrowse(cwd, {
      ...rootOptions(parsed),
      ...(parsed.flags.has("due") ? { due: true } : {}),
      ...(parsed.flags.has("leech") ? { leech: true } : {}),
      ...str(parsed, "strand"),
      ...str(parsed, "tier"),
    }),
  tree: (cwd, parsed) => commandTree(cwd, rootOptions(parsed)),
  stats: (cwd, parsed) => commandStats(cwd, rootOptions(parsed)),
  forget: (cwd, parsed) =>
    commandForget(cwd, need(parsed, 0, "笔记路径"), rootOptions(parsed)),
  remember: (cwd, parsed) =>
    commandRemember(cwd, need(parsed, 0, "笔记路径"), rootOptions(parsed)),
  origin: (cwd, parsed) =>
    commandOrigin(cwd, parsed.positional[0], rootOptions(parsed)),
  draw: (cwd, parsed) =>
    commandDraw(cwd, need(parsed, 0, "图片路径"), {
      ...rootOptions(parsed),
      ...(parsed.flags.has("html-only") ? { htmlOnly: true } : {}),
    }),
  mark: (cwd, parsed) =>
    commandMark(cwd, need(parsed, 0, "笔记路径"), {
      ...rootOptions(parsed),
      ...str(parsed, "text"),
    }),
};

export async function run(argv: readonly string[]): Promise<number> {
  const cwd = process.cwd();
  let parsed: Parsed;
  try {
    parsed = parse(argv);
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
  setJsonMode(parsed.flags.has("json"));

  if (
    parsed.flags.has("help") ||
    parsed.command === "help" ||
    parsed.command === "--help"
  ) {
    raw(HELP);
    return 0;
  }

  try {
    // 普通对象的查找会命中 toString 这类原型方法，必须只认自己的键。
    const handler = Object.hasOwn(DISPATCH, parsed.command)
      ? DISPATCH[parsed.command]
      : undefined;
    if (handler === undefined) {
      process.stderr.write(`不认识的命令：${parsed.command}\n\n`);
      process.stderr.write(HELP);
      return 1;
    }
    return await handler(cwd, parsed);
  } catch (error) {
    if (error instanceof CliError) {
      process.stderr.write(`错误：${error.message}\n`);
      return 1;
    }
    process.stderr.write(`意外错误：${(error as Error).message}\n`);
    return 1;
  }
}
