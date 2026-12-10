/**
 * 过载只改到期日，不记欠账（ADR 0033、0048）。
 * 自动推迟不碰「今天才到期」和今天队列里会读到的高优先。
 * 铺开把积压分到接下来的几天，并且跳过今天已经推迟过的 id，避免和自动推迟叠两次。
 */

export interface LoadItem {
  readonly id: string;
  readonly path: string;
  readonly priority: number;
  readonly due: string | null;
  readonly retired: boolean;
  readonly held: boolean;
}

export function autoPostponeTargets(
  items: readonly LoadItem[],
  keptPaths: ReadonlySet<string>,
  today: string,
  below: number,
  postponedToday: ReadonlySet<string>
): LoadItem[] {
  return items.filter((item) => {
    if (item.retired || item.held) return false;
    if (keptPaths.has(item.path)) return false;
    if (postponedToday.has(item.id)) return false;
    if (item.priority < below) return false;
    // 当天到期或还没排期的不动。只推昨天及更早仍压着的。
    if (item.due === null || item.due >= today) return false;
    return true;
  });
}

export function batchPostponeTargets(
  items: readonly LoadItem[],
  keptPaths: ReadonlySet<string>,
  today: string,
  options: {
    readonly prefix?: string;
    readonly below?: number;
    readonly strandIds?: ReadonlySet<string>;
  }
): LoadItem[] {
  return items.filter((item) => {
    if (item.retired || item.held) return false;
    if (keptPaths.has(item.path)) return false;
    if (options.prefix && !item.path.startsWith(options.prefix)) return false;
    if (options.below !== undefined && item.priority < options.below) return false;
    if (options.strandIds && !options.strandIds.has(item.id)) return false;
    // 还没到期的不往后再推。没排期的和已经到期的才是积压。
    if (item.due !== null && item.due > today) return false;
    return true;
  });
}

/** 第 i 条落到第几天（从 1 到 days）。条数在各天之间尽量均匀。 */
export function spreadOffsets(count: number, days: number): number[] {
  const span = Math.max(1, Math.round(days));
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const bucket = Math.floor((i * span) / Math.max(1, count));
    out.push(Math.min(span, bucket + 1));
  }
  return out;
}
