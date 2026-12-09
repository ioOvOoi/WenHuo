/**
 * 切片正文里的标记解析。ADR 0023。
 *
 * `==文字==`  高亮，只是标注，不生成卡片。
 * `{{cN::文字}}` 挖空。同一个 N 出现多次是一题多空，合起来一张卡（ADR 0043）。
 *
 * 不做嵌套：`{{c1::外 {{c2::内}}}}` 视为两处未闭合，报错。
 * 代码围栏与行内代码里的挖空不算，避免把语法示例收成卡片。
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

/**
 * 取出全部挖空标记，按出现顺序。
 * 同一编号可以出现多次（一题多空）。未闭合、嵌套、空内容抛错。
 * 代码围栏与行内代码里的不算。
 */
export function parseClozes(text: string): ClozeMark[] {
  const marks: ClozeMark[] = [];
  const fences = fencedRanges(text);
  const code = inlineCodeRanges(text);

  CLOZE_OPEN.lastIndex = 0;
  for (let m = CLOZE_OPEN.exec(text); m !== null; m = CLOZE_OPEN.exec(text)) {
    const marker = m[1];
    if (marker === undefined) continue;
    if (isFenced({ start: m.index }, fences) || isInside(m.index, code)) {
      continue;
    }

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

/** 取出全部高亮，按出现顺序。高亮不生成卡片。代码围栏与行内代码里的不算。 */
export function parseHighlights(text: string): HighlightMark[] {
  const marks: HighlightMark[] = [];
  const fences = fencedRanges(text);
  const code = inlineCodeRanges(text);
  HIGHLIGHT.lastIndex = 0;
  for (let m = HIGHLIGHT.exec(text); m !== null; m = HIGHLIGHT.exec(text)) {
    const body = m[1];
    if (body === undefined) continue;
    if (isFenced({ start: m.index }, fences)) continue;
    // 两端的 `==` 有一个落在行内代码里，就不是 Markdown 高亮。
    // 否则 `` `a == b` `` 与下一行的 `` `c == d` `` 会被配成一对，切出代码片段。
    const end = m.index + m[0].length;
    if (isInside(m.index, code)) {
      // 开口在代码里：这个匹配是假的，但它把后面的真高亮一起吞了。
      // 从开口的 == 之后重找，不能直接 continue。
      HIGHLIGHT.lastIndex = m.index + 2;
      continue;
    }
    if (isInside(end - 1, code)) continue;
    marks.push({ text: body, start: m.index, end });
  }
  return marks;
}

/** 偏移是否落在某个区间里（左闭右开）。 */
function isInside(
  offset: number,
  ranges: ReadonlyArray<readonly [number, number]>
): boolean {
  return ranges.some(([start, end]) => offset >= start && offset < end);
}

/**
 * 行内代码的 [start, end) 区间，含两端反引号。
 * 只在同一行内配对：反引号不跨换行，跟 Markdown 的行内代码一致。
 * 反引号段数必须相等（`` `x` `` 与 ``` ``a`b`` ``` 各自配对）。
 */
function inlineCodeRanges(text: string): Array<readonly [number, number]> {
  const ranges: Array<readonly [number, number]> = [];
  for (const line of splitLines(text)) {
    const raw = line.text;
    let i = 0;
    while (i < raw.length) {
      if (raw[i] !== "`") {
        i++;
        continue;
      }
      let openLen = 0;
      while (i + openLen < raw.length && raw[i + openLen] === "`") openLen++;
      const contentStart = i + openLen;
      let j = contentStart;
      let closeEnd = -1;
      while (j < raw.length) {
        if (raw[j] !== "`") {
          j++;
          continue;
        }
        let runLen = 0;
        while (j + runLen < raw.length && raw[j + runLen] === "`") runLen++;
        if (runLen === openLen) {
          closeEnd = j + runLen;
          break;
        }
        j += runLen;
      }
      // 没配上对的反引号不算代码，就当普通文字继续往后找。
      if (closeEnd === -1) {
        i = contentStart;
        continue;
      }
      ranges.push([line.start + i, line.start + closeEnd]);
      i = closeEnd;
    }
  }
  return ranges;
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

/** 这篇里出现过的挖空编号，按第一次出现的顺序，同一编号只留一次。 */
export function clozeNumbers(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const mark of parseClozes(text)) {
    if (seen.has(mark.marker)) continue;
    seen.add(mark.marker);
    out.push(mark.marker);
  }
  return out;
}

const DEFAULT_HOLE = "[…]";

/**
 * 遮住挖空。不传 target 时全部遮住；传了就只遮那一号，其余露出答案。
 * 遮住的是计算出来的题面，不改原文。
 */
export function concealClozes(
  text: string,
  target?: string,
  hole = DEFAULT_HOLE
): string {
  const ordered = [...parseClozes(text)].sort((a, b) => b.start - a.start);
  let out = text;
  for (const mark of ordered) {
    const hide = target === undefined || mark.marker === target;
    const replacement = hide ? hole : mark.text;
    out = out.slice(0, mark.start) + replacement + out.slice(mark.end);
  }
  return out;
}

/** 揭开全部挖空，只留答案文字。高亮原样留下。 */
export function revealClozes(text: string): string {
  const ordered = [...parseClozes(text)].sort((a, b) => b.start - a.start);
  let out = text;
  for (const mark of ordered) {
    out = out.slice(0, mark.start) + mark.text + out.slice(mark.end);
  }
  return out;
}

/**
 * 揭开某一号，其余编号继续遮住。
 * 复习 c1 时不能把 c2 的答案一并写出来。
 */
export function revealCloze(
  text: string,
  marker: string,
  hole = DEFAULT_HOLE
): string {
  const ordered = [...parseClozes(text)].sort((a, b) => b.start - a.start);
  let out = text;
  for (const mark of ordered) {
    const replacement = mark.marker === marker ? mark.text : hole;
    out = out.slice(0, mark.start) + replacement + out.slice(mark.end);
  }
  return out;
}

/**
 * 一张卡要带走的那段话：含这个编号的段落，标记原样留下。
 * 段落以空行分开。找不到段落时用整篇正文。
 */
export function passageForCloze(text: string, marker: string): string {
  const marks = parseClozes(text).filter((mark) => mark.marker === marker);
  if (marks.length === 0) {
    throw new MarkerError(`没有这个挖空：${marker}`);
  }
  const blocks: Array<{ start: number; end: number }> = [];
  const gap = /\r?\n[ \t]*\r?\n/g;
  let start = 0;
  for (let found = gap.exec(text); found !== null; found = gap.exec(text)) {
    blocks.push({ start, end: found.index });
    start = found.index + found[0].length;
  }
  blocks.push({ start, end: text.length });
  const hit = blocks.filter((block) =>
    marks.some((mark) => mark.start >= block.start && mark.start < block.end)
  );
  const from = hit[0]?.start ?? 0;
  const to = hit[hit.length - 1]?.end ?? text.length;
  return text.slice(from, to).trim();
}

/**
 * 把切片正文变成「填空后」的样子：遮住某一张卡，其余卡片露出答案。
 * 用于终端复习。
 */
export function renderCloze(
  text: string,
  target: string,
  hole = DEFAULT_HOLE
): string {
  return concealClozes(text, target, hole);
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

  // 位置落在围栏里时，这一行会被当成围栏内容，写进去也读不回来。
  // 追加到文件末尾不算落在任何一行里，末尾围栏另有上面的检查。
  if (target < body.length) {
    const host = lines.findLast((line) => line.start <= target);
    if (host !== undefined && isFenced(host, fences)) {
      throw new MarkerError(
        "阅读点不能记在代码围栏里。先把 ``` 或 ~~~ 补上，或换个位置。"
      );
    }
  }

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
