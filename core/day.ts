const DAY_MS = 86_400_000;

/** 本地时区的日键。 */
export function dayKey(at: number): string {
  const d = new Date(at);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isDay(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
}

/** 把 YYYY-MM-DD 解析成本地零点。 */
export function parseDay(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) throw new Error(`日期格式应为 YYYY-MM-DD：${value}`);
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (!isDay(value)) throw new Error(`不是有效日期：${value}`);
  return date;
}

export function addDays(value: string, n: number): string {
  const d = parseDay(value);
  d.setDate(d.getDate() + n);
  return dayKey(d.getTime());
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / DAY_MS);
}

/** 今天本地零点的 epoch 毫秒。 */
export function startOfDay(at: number): number {
  return parseDay(dayKey(at)).getTime();
}
