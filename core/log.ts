/**
 * 只追加的 ndjson 日志。一行一条记录，空行跳过。
 * 解析失败要报到具体行号，不能静默丢弃——流水是唯一不可再生的数据。
 */
export function parseNdjson<T>(text: string, source: string): T[] {
  const out: T[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim() === "") continue;
    try {
      out.push(JSON.parse(line) as T);
    } catch {
      throw new Error(`${source}:${i + 1} 不是合法 JSON`);
    }
  }
  return out;
}

export function stringifyEntry(entry: unknown): string {
  return `${JSON.stringify(entry)}\n`;
}

/** 把多条记录拼成一段可追加的文本。 */
export function serializeLog(entries: readonly unknown[]): string {
  return entries.map(stringifyEntry).join("");
}
