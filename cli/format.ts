/**
 * 终端里的正文呈现（ADR 0035，已被 ADR 0041 取代）。不引第三方包，不做全屏 TUI。
 *
 * 无颜色时正文原样：不剥 `==`（ADR 0041）。有颜色时只给真正的 `==高亮==` 上反显。
 * 行内代码与代码围栏里的 `==` 一律留下。连续空行折成一空行、按终端宽度折行，
 * 这两件旧行为留着，不再扩展。
 */

import { parseHighlights } from "../core/markers.ts";
import { displayWidth } from "./render.ts";

const FENCE = /^\s*(```|~~~)/;

export interface FormatOptions {
  /** 折行宽度，按显示宽度算。 */
  readonly width: number;
  /** 关掉 ANSI 时只折行与折空行。 */
  readonly color: boolean;
}

/** 环境是否允许 ANSI：有 TTY、没设 NO_COLOR、没被 TERM=dumb 关掉。 */
export function useColor(stream: { isTTY?: boolean }): boolean {
  if (process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== "")
    return false;
  if (process.env.TERM === "dumb") return false;
  return stream.isTTY === true;
}

function reverse(text: string): string {
  return `\u001B[7m${text}\u001B[0m`;
}

/**
 * 有颜色时，把这一行里真正的 `==高亮==` 换成反显。
 * 行内代码里的 `==` 不配成一对，也不剥掉。无颜色时原样返回。
 * 围栏内不调用这个。
 */
function paint(line: string, color: boolean): string {
  if (!color) return line;
  const marks = parseHighlights(line);
  if (marks.length === 0) return line;
  let out = line;
  for (let index = marks.length - 1; index >= 0; index -= 1) {
    const mark = marks[index];
    if (mark === undefined) continue;
    out = `${out.slice(0, mark.start)}${reverse(mark.text)}${out.slice(mark.end)}`;
  }
  return out;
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
        ansiOpen =
          code === "\u001B[7m" ? true : code === "\u001B[0m" ? false : ansiOpen;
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
    result.push(...wrap(paint(trimmed, options.color), options.width));
  }

  while (result.length > 0 && result[result.length - 1] === "") result.pop();
  return result.join("\n");
}

/** 当前终端宽度。非 TTY 时给 80。 */
export function terminalWidth(): number {
  const width = process.stdout.columns;
  return Number.isFinite(width) && (width as number) > 0
    ? (width as number)
    : 80;
}
