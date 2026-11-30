/**
 * 只追加的 ndjson 流水。一行一条记录，空行跳过。
 *
 * 读已有流水用宽松解析：坏行摘出来，其余照用。进程被杀留下半行是常态。
 * 写入仍用严格解析，半行不许被当成一条记录落盘。
 */

export interface BadNdjsonLine {
  /** 从 1 开始。 */
  readonly line: number;
  readonly text: string;
  /** 文件末尾没有换行，多半是进程被杀时留下的半行。 */
  readonly trailing: boolean;
  /** 这一行之后还有成功读出的记录。 */
  readonly followed: boolean;
}

export interface LenientNdjson<T> {
  readonly records: T[];
  readonly bad: readonly BadNdjsonLine[];
}

/** 坏行不抛错。调用方决定警告、隔离，还是继续用读到的记录。 */
export function parseNdjsonLenient<T>(text: string): LenientNdjson<T> {
  const records: T[] = [];
  const recordLines: number[] = [];
  const raw: Array<Omit<BadNdjsonLine, "followed">> = [];
  const endsWithNewline = text.endsWith("\n") || text.endsWith("\r");
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim() === "") continue;
    const lineNo = i + 1;
    try {
      records.push(JSON.parse(line) as T);
      recordLines.push(lineNo);
    } catch {
      raw.push({
        line: lineNo,
        text: line,
        trailing: i === lines.length - 1 && !endsWithNewline,
      });
    }
  }
  const bad = raw.map((item) => ({
    ...item,
    followed: recordLines.some((lineNo) => lineNo > item.line),
  }));
  return { records, bad };
}

/** 严格解析。任何坏行都抛错，错误里带文件名与行号。 */
export function parseNdjson<T>(text: string, source: string): T[] {
  const parsed = parseNdjsonLenient<T>(text);
  const first = parsed.bad[0];
  if (first) throw new Error(`${source}:${first.line} 不是合法 JSON`);
  return parsed.records;
}

export function stringifyEntry(entry: unknown): string {
  return `${JSON.stringify(entry)}\n`;
}

/** 把多条记录拼成一段可追加的文本。 */
export function serializeLog(entries: readonly unknown[]): string {
  return entries.map(stringifyEntry).join("");
}
