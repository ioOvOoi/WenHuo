/**
 * 切片正文里的标记解析。ADR 0023。
 *
 * `==文字==`  高亮，只是标注，不生成卡片。
 * `{{cN::文字}}` 挖空，生成一张编号为 cN 的卡片。
 *
 * 不做嵌套：`{{c1::外 {{c2::内}}}}` 视为两处未闭合，报错。
 */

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
    if (fences.some(([start, end]) => m.index >= start && m.index < end))
      continue;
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
