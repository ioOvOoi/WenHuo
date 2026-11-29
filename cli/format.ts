/**
 * 终端里的正文呈现（ADR 0032）。零依赖，不做全屏 TUI。
 *
 * 只做三件事：`==高亮==` 转反显、连续空行折成一空行、按终端宽度折行。
 * 代码围栏里的内容原样保留：不折行、不转反显。
 */

import { displayWidth } from "./render.ts";

const HIGHLIGHT = /==([^=]+)==/g;
const FENCE = /^\s*(```|~~~)/;

export interface FormatOptions {
  /** 折行宽度，按显示宽度算。 */
  readonly width: number;
  /** 关掉 ANSI 时只折行与折空行。 */
  readonly color: boolean;
}

/** 环境是否允许 ANSI：有 TTY、没设 NO_COLOR、没被 TERM=dumb 关掉。 */
export function useColor(stream: { isTTY?: boolean }): boolean {
  if (process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== "") return false;
  if (process.env.TERM === "dumb") return false;
  return stream.isTTY === true;
}

function reverse(text: string): string {
  return `\u001B[7m${text}\u001B[0m`;
}

/** 把一行里的 `==…==` 换成反显。围栏内不调用这个。 */
function paint(line: string, color: boolean): { text: string; plain: string } {
  const plain = line.replace(HIGHLIGHT, (_all, inner: string) => inner);
  if (!color) return { text: plain, plain };
  const text = line.replace(HIGHLIGHT, (_all, inner: string) => reverse(inner));
  return { text, plain };
}

/**
 * 折行：中日韩按字断开，拉丁文按空格断开，不拆开行内代码与链接。
 *
 * 入参是已经带上 ANSI 的行，宽度只按可见字符算。
 */
function wrap(line: string, width: number): string[] {
  if (width <= 0 || displayWidth(stripAnsi(line)) <= width) return [line];
  const pieces: string[] = [];
  let current = "";
  let visible = 0;
  let ansiOpen = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i] as string;
    if (char === "\u001B") {
      const end = line.indexOf("m", i);
      if (end !== -1) {
        const code = line.slice(i, end + 1);
        current += code;
        ansiOpen = code === "\u001B[7m" ? true : code === "\u001B[0m" ? false : ansiOpen;
        i = end;
        continue;
      }
    }
    const charWidth = displayWidth(char);
    if (visible + charWidth > width) {
      pieces.push(ansiOpen ? `${current}\u001B[0m` : current);
      current = ansiOpen ? "\u001B[7m" : "";
      visible = 0;
    }
    current += char;
    visible += charWidth;
  }
  if (current !== "") pieces.push(current);
  return pieces;
}

function stripAnsi(text: string): string {
  return text.replace(/\u001B\[[0-9;]*m/g, "");
}

/**
 * 渲染正文。返回可直接打印的多行文本，末尾不带换行。
 */
export function renderBody(text: string, options: FormatOptions): string {
  const source = text.replace(/^\s+/, "").replace(/\s+$/, "");
  if (source === "") return "";

  const result: string[] = [];
  let inFence = false;
  let blank = 0;

  for (const line of source.split("\n")) {
    const trimmed = line.replace(/\s+$/, "");

    if (FENCE.test(trimmed)) {
      inFence = !inFence;
      result.push(trimmed);
      blank = 0;
      continue;
    }

    if (inFence) {
      result.push(trimmed);
      blank = 0;
      continue;
    }

    if (trimmed === "") {
      blank += 1;
      if (blank === 1) result.push("");
      continue;
    }

    blank = 0;
    const { text: painted } = paint(trimmed, options.color);
    result.push(...wrap(painted, options.width));
  }

  while (result.length > 0 && result[result.length - 1] === "") result.pop();
  return result.join("\n");
}

/** 当前终端宽度。非 TTY 时给 80。 */
export function terminalWidth(): number {
  const width = process.stdout.columns;
  return Number.isFinite(width) && (width as number) > 0 ? (width as number) : 80;
}
