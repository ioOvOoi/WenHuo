/**
 * 切片正文里的标记解析。ADR 0023。
 *
 * `==文字==`  高亮，只是标注，不生成卡片。
 * `{{cN::文字}}` 挖空，生成一张编号为 cN 的卡片。
 *
 * 不做嵌套：`{{c1::外 {{c2::内}}}}` 视为两处未闭合，报错。
 *
 * 另外管阅读点那一行 `<!-- wh-point -->`（ADR 0042）：它标位置不标内容，
 * 读写都在原始字节上做，保留 CRLF/LF/CR 与 BOM。
 */

import { dominantEol, splitLines } from "./frontmatter.ts";

export interface ClozeMark {
  readonly marker: string;
  readonly text: string;
  /** 在正文里的起止偏移，含标记本身。 */
  readonly start: number;
  readonly end: number;
}

export interface HighlightMark {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export class MarkerError extends Error {
  override readonly name = "MarkerError";
}

const CLOZE_OPEN = /\{\{(c\d+)::/g;
const HIGHLIGHT = /==([^=]+)==/g;

/** 取出全部挖空标记，按出现顺序。编号重复或未闭合都抛错。 */
export function parseClozes(text: string): ClozeMark[] {
  const marks: ClozeMark[] = [];
  const seen = new Set<string>();

  CLOZE_OPEN.lastIndex = 0;
  for (let m = CLOZE_OPEN.exec(text); m !== null; m = CLOZE_OPEN.exec(text)) {
    const marker = m[1];
    if (marker === undefined) continue;
    if (seen.has(marker)) {
      throw new MarkerError(`挖空编号重复：${marker}`);
    }
    seen.add(marker);

    const bodyStart = m.index + m[0].length;
    // 从正文起点找到配对的 `}}`，中间不允许再出现 `{{`。
    let depthFree = bodyStart;
    let close = -1;
    while (depthFree < text.length) {
      const nextOpen = text.indexOf("{{", depthFree);
      const nextClose = text.indexOf("}}", depthFree);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        throw new MarkerError(`挖空标记不能嵌套：${marker}`);
      }
      close = nextClose;
      break;
    }
    if (close === -1) {
      throw new MarkerError(`挖空标记未闭合：${marker}`);
    }

    const body = text.slice(bodyStart, close);
    if (body.length === 0) {
      throw new MarkerError(`挖空内容为空：${marker}`);
    }
    marks.push({
      marker,
      text: body,
      start: m.index,
      end: close + 2,
    });
  }

  return marks;
}

/** 取出全部高亮，按出现顺序。高亮不生成卡片。代码围栏里的不算。 */
export function parseHighlights(text: string): HighlightMark[] {
  const marks: HighlightMark[] = [];
  const fences = fencedRanges(text);
  HIGHLIGHT.lastIndex = 0;
  for (let m = HIGHLIGHT.exec(text); m !== null; m = HIGHLIGHT.exec(text)) {
    const body = m[1];
    if (body === undefined) continue;
    if (isFenced({ start: m.index }, fences)) continue;
    marks.push({ text: body, start: m.index, end: m.index + m[0].length });
  }
  return marks;
}

/** 代码围栏的 [start, end) 区间。``` 与 ~~~ 都算，未闭合的围栏算到文件尾。 */
function fencedRanges(text: string): Array<readonly [number, number]> {
  const ranges: Array<readonly [number, number]> = [];
  let open: number | null = null;
  let lineStart = 0;
  for (let i = 0; i <= text.length; i++) {
    if (i !== text.length && text[i] !== "\n") continue;
    const line = text.slice(lineStart, i).trimStart();
    if (line.startsWith("```") || line.startsWith("~~~")) {
      if (open === null) {
        open = lineStart;
      } else {
        ranges.push([open, i]);
        open = null;
      }
    }
    lineStart = i + 1;
  }
  if (open !== null) ranges.push([open, text.length]);
  return ranges;
}

/**
 * 把切片正文变成「填空后」的样子：遮住某一张卡，其余卡片露出答案。
 * 用于终端复习。
 */
export function renderCloze(
  text: string,
  target: string,
  hole = "[…]"
): string {
  return text.replace(
    /\{\{(c\d+)::([\s\S]*?)\}\}/g,
    (_all, marker: string, body: string) => (marker === target ? hole : body)
  );
}

/**
 * 高亮正文写成切片引用块时的样子。
 * 写入与判重都用这一份，避免多行高亮对不上。
 */
export function normalizeQuoted(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join("\n");
}

/** 把标记去掉，只留文字。用于计算指纹与终端宽度。 */
export function stripMarks(text: string): string {
  return text
    .replace(/\{\{c\d+::([\s\S]*?)\}\}/g, "$1")
    .replace(/==([^=]+)==/g, "$1");
}

/*
 * 阅读点（ADR 0042）。
 *
 * 正文里单独一行 `<!-- wh-point -->`，标位置不标内容。
 * 读写都在原始字节上做：行尾符与 BOM 一律保留。
 */

/** 阅读点那一行的固定文字。不含行尾符。 */
export const READ_POINT = "<!-- wh-point -->";

/** 字节顺序标记。写回时原样放回。 */
const BOM = "\uFEFF";

/** 这一行的文字就是阅读点（前后空白允许）。 */
function isReadPointText(text: string): boolean {
  return text.trim() === READ_POINT;
}

/** 正文里的一处阅读点，报的是它所在行的位置。 */
export interface ReadPointMark {
  /** 在这一行之前已经有多少个字符，也就是这一行的起点。 */
  readonly start: number;
  /** 行尾符之后的偏移，也就是这一行的终点（不含）。 */
  readonly end: number;
}

/** 这一行是否落在代码围栏里。围栏内的标记一律不认。 */
function isFenced(
  line: { start: number },
  fences: ReadonlyArray<readonly [number, number]>
): boolean {
  return fences.some(([start, end]) => line.start >= start && line.start < end);
}

/**
 * 找出阅读点所在行。
 *
 * - 一篇里有多行时，认最后一行。
 * - 代码围栏（``` 与 ~~~）里的不算。
 * - 找不到返回 null：这篇没有阅读点，从开头读，不报错。
 */
export function findReadPoint(text: string): ReadPointMark | null {
  const shift = text.startsWith(BOM) ? 1 : 0;
  const body = shift === 0 ? text : text.slice(1);
  const fences = fencedRanges(body);
  let found: ReadPointMark | null = null;
  for (const line of splitLines(body)) {
    if (!isReadPointText(line.text)) continue;
    if (isFenced(line, fences)) continue;
    found = { start: line.start + shift, end: line.end + shift };
  }
  return found;
}

/**
 * 把阅读点写到新位置，返回新全文。
 *
 * - 先删掉文件里已有的所有阅读点行，再在 `at` 处插一行。
 * - `at` 默认是文件末尾。插在某一行中间时，新行落在这一行的前面。
 * - 除这一行之外，返回值的其余字节与入参逐字相同：行尾符、BOM 都不动。
 */
export function writeReadPoint(text: string, at?: number): string {
  const bom = text.startsWith(BOM) ? BOM : "";
  const body = bom === "" ? text : text.slice(1);
  const lines = splitLines(body);
  const fences = fencedRanges(body);
  const eol = dominantEol(lines);

  // 空文件：只写这一行。
  if (body === "") return `${bom}${READ_POINT}${eol}`;

  // 末尾的围栏没合上时，这一行会被当成围栏内容，写进去也读不回来。
  const tail = fences[fences.length - 1];
  if (tail !== undefined && tail[1] === body.length) {
    throw new MarkerError(
      "正文末尾的代码围栏没有闭合。先把 ``` 或 ~~~ 补上，再记阅读点。"
    );
  }

  const kept: Array<{ text: string; start: number; eol: string }> = [];
  for (const line of lines) {
    if (!isFenced(line, fences) && isReadPointText(line.text)) continue;
    kept.push({ text: line.text, start: line.start, eol: line.eol });
  }

  const target =
    at === undefined ? body.length : Math.max(0, Math.min(at, body.length));

  // 插在哪一行之前。落在文件末尾时追加到最后。
  let insertAt = kept.length;
  if (target < body.length) {
    const index = kept.findIndex((line) => line.start >= target);
    if (index !== -1) insertAt = index;
  }

  const parts = kept.slice();
  parts.splice(insertAt, 0, { text: READ_POINT, start: -1, eol });

  // 原文件以行尾符结尾时，新行也带一个；原来就没结尾换行的，最后一行也不补。
  const endedWithEol = /[\r\n]$/.test(body);
  const rendered = parts
    .map((part, index) => {
      const isLast = index === parts.length - 1;
      if (isLast && !endedWithEol) return part.text;
      return part.text + (part.eol === "" ? eol : part.eol);
    })
    .join("");

  return bom + rendered;
}
