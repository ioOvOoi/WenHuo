/**
 * 输出。默认给人看，`--json` 给机器（ADR 0027）。
 */

let jsonMode = false;

/** 输出的去处。测试里换成收集器，生产里就是 stdout。 */
let sink: (text: string) => void = (text) => {
  process.stdout.write(text);
};

export function setSink(next: (text: string) => void): void {
  sink = next;
}

export function setJsonMode(on: boolean): void {
  jsonMode = on;
}

export function isJson(): boolean {
  return jsonMode;
}

export function out(line: string): void {
  sink(`${line}\n`);
}

/** 原样输出，不补换行。 */
export function raw(text: string): void {
  sink(text);
}

/** 机器读的输出。字段名必须与 core 类型同名。 */
export function emitJson(value: unknown): void {
  sink(`${JSON.stringify(value, null, 2)}\n`);
}

/** 人读的分节标题。 */
export function heading(text: string): void {
  out("");
  out(text);
}

/** 两列表格，按显示宽度对齐（中日韩字符算两格）。 */
export function columns(rows: readonly (readonly [string, string])[]): void {
  if (rows.length === 0) return;
  const width = Math.max(...rows.map(([left]) => displayWidth(left)));
  for (const [left, right] of rows) {
    const pad = " ".repeat(Math.max(0, width - displayWidth(left)));
    out(right === "" ? left : `${left}${pad}  ${right}`);
  }
}

export function displayWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    width += code >= 0x1100 && isWide(code) ? 2 : 1;
  }
  return width;
}

function isWide(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6)
  );
}
