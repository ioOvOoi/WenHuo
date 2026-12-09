/**
 * 只碰 frontmatter 里的 `wh: <id>` 一行（ADR 0030）。
 *
 * 两条硬约束：
 * 1. 读写都在**原始字节**上做，不归一化行尾、不丢 BOM。
 * 2. 除了那一行，其余内容逐字不变。
 */

import type { NoteId } from "./types.ts";

const FRONTMATTER_FENCE = /^---[ \t]*$/;
const ID_LINE = /^wh:[ \t]*(.*?)[ \t]*$/;

interface Line {
  /** 不含行尾符。 */
  readonly text: string;
  readonly start: number;
  readonly end: number;
  /** 这一行带的行尾符，可能是 ""、"\\n"、"\\r\\n" 或 "\\r"。 */
  readonly eol: string;
}

/** 把文本切成行，保留每行在原文里的偏移与行尾符。 */
export function splitLines(text: string): Line[] {
  const out: Line[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== "\n" && ch !== "\r") continue;
    const eol = ch === "\r" && text[i + 1] === "\n" ? "\r\n" : ch;
    out.push({ text: text.slice(start, i), start, end: i + eol.length, eol });
    i += eol.length - 1;
    start = i + 1;
  }
  if (start < text.length || out.length === 0) {
    out.push({ text: text.slice(start), start, end: text.length, eol: "" });
  }
  return out;
}

/** 文件里最常见的行尾符；一个都没有时用平台无关的 \n。 */
export function dominantEol(lines: readonly Line[]): string {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (const line of lines) {
    if (line.eol === "\r\n") crlf++;
    else if (line.eol === "\n") lf++;
    else if (line.eol === "\r") cr++;
  }
  // 纯 CR 的文件以前被当成 LF，写回后行尾符就变了（ADR 0042 要求保留）。
  if (cr > crlf && cr > lf) return "\r";
  return crlf > lf ? "\r\n" : "\n";
}

/** frontmatter 的边界：闭合围栏所在行的下标，没有返回 -1。 */
function fenceEnd(lines: readonly Line[]): number {
  const first = lines[0];
  if (!first || !FRONTMATTER_FENCE.test(first.text.trim())) return -1;
  for (let i = 1; i < lines.length; i++) {
    if (FRONTMATTER_FENCE.test((lines[i] as Line).text.trim())) return i;
  }
  return -1;
}

function unquote(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed) as string;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** id 一律用双引号包起来：全数字的 id 会被 YAML 读成数字，Obsidian 回写时可能改值。 */
function renderId(id: NoteId): string {
  return JSON.stringify(id);
}

/** 一行 `wh: "<id>"`，不含行尾符。 */
export function idLine(id: NoteId): string {
  return `wh: ${renderId(id)}`;
}

/** 从原文读出 id；没有 `wh:` 行返回 null。 */
export function parseId(text: string): NoteId | null {
  const lines = splitLines(text);
  const end = fenceEnd(lines);
  if (end === -1) return null;
  for (let i = 1; i < end; i++) {
    const match = ID_LINE.exec((lines[i] as Line).text);
    if (!match) continue;
    const value = unquote(match[1] ?? "");
    return value === "" || value === "~" || value === "null" ? null : value;
  }
  return null;
}

/**
 * 返回 frontmatter 之后的正文，原样未归一化。
 * 没有 frontmatter 时整篇都是正文。
 */
export function splitNote(text: string): {
  frontmatter: string | null;
  body: string;
} {
  const lines = splitLines(text);
  const end = fenceEnd(lines);
  if (end === -1) return { frontmatter: null, body: text };
  const first = lines[0] as Line;
  const last = lines[end] as Line;
  return {
    frontmatter: text.slice(first.end, last.start),
    body: text.slice(last.end),
  };
}

const DUE_LINE = /^wh-due:[ \t]*(.*?)[ \t]*$/;
const PRIORITY_LINE = /^wh-priority:[ \t]*(.*?)[ \t]*$/;

/** frontmatter 里已经写着的到期日与优先级。没有这一行就是 null，并标 has。 */
export interface StoredProjection {
  readonly due: string | null;
  readonly priority: number | null;
  readonly hasDue: boolean;
  readonly hasPriority: boolean;
}

function fieldValue(raw: string | undefined): string | null {
  const value = unquote(raw ?? "");
  return value === "" || value === "~" || value === "null" ? null : value;
}

/** 读出 `wh-due` 与 `wh-priority`。不改原文。 */
export function readProjection(text: string): StoredProjection {
  const lines = splitLines(text);
  const end = fenceEnd(lines);
  let due: string | null = null;
  let priority: number | null = null;
  let hasDue = false;
  let hasPriority = false;
  if (end === -1) return { due, priority, hasDue, hasPriority };
  for (let i = 1; i < end; i++) {
    const raw = (lines[i] as Line).text;
    const dueMatch = DUE_LINE.exec(raw);
    if (dueMatch) {
      hasDue = true;
      due = fieldValue(dueMatch[1]);
    }
    const priorityMatch = PRIORITY_LINE.exec(raw);
    if (priorityMatch) {
      hasPriority = true;
      const value = fieldValue(priorityMatch[1]);
      const parsed = value === null ? Number.NaN : Number(value);
      priority = Number.isInteger(parsed) ? parsed : null;
    }
  }
  return { due, priority, hasDue, hasPriority };
}

/**
 * 写入 `wh-due` / `wh-priority`，返回新全文。
 *
 * `due` 为 null 表示删掉这一行；不传表示不动。
 * `priority` 不传表示不动。
 * 现有行的文字已经相同，或要删的行本来就没有，就返回原字符串。
 * 行尾符、BOM、其余字节都保留（ADR 0036）。
 */
export function writeProjection(
  text: string,
  patch: { due?: string | null; priority?: number }
): string {
  let out = text;
  if (patch.due !== undefined) {
    out = writeField(
      out,
      DUE_LINE,
      patch.due === null ? null : `wh-due: ${patch.due}`
    );
  }
  if (patch.priority !== undefined) {
    out = writeField(out, PRIORITY_LINE, `wh-priority: ${patch.priority}`);
  }
  return out;
}

function writeField(
  text: string,
  pattern: RegExp,
  lineText: string | null
): string {
  const lines = splitLines(text);
  const end = fenceEnd(lines);
  const eol = dominantEol(lines);

  if (end === -1) {
    if (lineText === null) return text;
    const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
    const rest = bom === "" ? text : text.slice(1);
    return `${bom}---${eol}${lineText}${eol}---${eol}${rest}`;
  }

  for (let i = 1; i < end; i++) {
    const line = lines[i] as Line;
    if (!pattern.test(line.text)) continue;
    if (lineText === null) {
      return text.slice(0, line.start) + text.slice(line.end);
    }
    if (line.text === lineText) return text;
    return (
      text.slice(0, line.start) + lineText + line.eol + text.slice(line.end)
    );
  }

  if (lineText === null) return text;
  const close = lines[end] as Line;
  const inserted = `${lineText}${close.eol === "" ? eol : close.eol}`;
  return text.slice(0, close.start) + inserted + text.slice(close.start);
}

/**
 * 写入 `wh: <id>`，返回新全文。
 *
 * - 已有这一行：只替换这一行的文字，行尾符与偏移全部保留。
 * - 没有这一行但有 frontmatter：插到闭合围栏之前。
 * - 没有 frontmatter：在最前面加一个块。
 *
 * 除这一行以外，返回值的其余字节与入参逐字相同。
 */
export function writeId(text: string, id: NoteId): string {
  const lines = splitLines(text);
  const end = fenceEnd(lines);
  const eol = dominantEol(lines);

  if (end !== -1) {
    for (let i = 1; i < end; i++) {
      const line = lines[i] as Line;
      if (!ID_LINE.test(line.text)) continue;
      return (
        text.slice(0, line.start) + idLine(id) + line.eol + text.slice(line.end)
      );
    }
    const close = lines[end] as Line;
    const inserted = `${idLine(id)}${close.eol === "" ? eol : close.eol}`;
    return text.slice(0, close.start) + inserted + text.slice(close.start);
  }

  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const rest = bom === "" ? text : text.slice(1);
  return `${bom}---${eol}${idLine(id)}${eol}---${eol}${rest}`;
}
