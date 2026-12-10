/**
 * 来源引用在切片、卡片、遮挡生成时抄一份快照（ADR 0047）。
 * 父 id 仍是回跳用的指针，以后改根文不会改写已经生成的子笔记。
 */

export function titleOf(body: string, fallback: string): string {
  const heading = /^#\s+(.+)$/m.exec(body);
  const title = heading?.[1]?.trim();
  return title && title !== "" ? title : fallback;
}

/** 根文自己写的「来源：」才算出处。子笔记里的 `来源：[[父]]` 是指针，不当作出处快照。 */
export function sourceOf(body: string, fallback: string): string {
  const match = /^来源：\s*(.+)$/m.exec(body);
  const line = match?.[1]?.trim() ?? "";
  if (line === "" || line.startsWith("[[")) return fallback;
  return line;
}

/** 生成子笔记时抄一份。已有的标题/出处接着往下传，不回写成指针。 */
export function citation(body: string, stem: string): string {
  const existing = readReference(body);
  const title = existing.title ?? titleOf(body, stem);
  const source = existing.source ?? sourceOf(body, title);
  return referenceBlock(title, source, stem);
}

export function referenceBlock(
  title: string,
  source: string,
  parentName: string
): string {
  return `标题：${title}\n出处：${source}\n来源：[[${parentName}]]\n`;
}

export interface ReferenceView {
  readonly title: string | null;
  readonly source: string | null;
}

export function readReference(body: string): ReferenceView {
  const title = /^标题：\s*(.+)$/m.exec(body)?.[1]?.trim() ?? null;
  const source = /^出处：\s*(.+)$/m.exec(body)?.[1]?.trim() ?? null;
  return { title, source };
}
