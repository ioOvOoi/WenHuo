/**
 * 图片遮挡（ADR 0024 / 0046）。
 *
 * 框写在图片旁边的同名 .json。卡片仍是流水里的 card 事件，
 * 调度走和挖空同一套 FSRS-7。这里只负责框、题面和自包含 HTML。
 */

export interface Box {
  readonly cloze: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const CLOZE = /^c[1-9]\d*$/;

export function sidecarPath(imagePath: string): string {
  const slash = imagePath.lastIndexOf("/");
  const dot = imagePath.lastIndexOf(".");
  const cut = dot > slash ? dot : imagePath.length;
  return `${imagePath.slice(0, cut)}.json`;
}

export function imageStem(path: string): string {
  const slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const base = path.slice(slash + 1);
  const dot = base.lastIndexOf(".");
  return dot === -1 ? base : base.slice(0, dot);
}

/** 框不合法时返回给人看的原因，合法返回 null。坐标是 0 到 100 的百分比。 */
export function boxError(box: Box): string | null {
  if (!CLOZE.test(box.cloze)) return "遮挡编号要像 c1。";
  const numbers = [box.x, box.y, box.w, box.h];
  if (numbers.some((n) => !Number.isFinite(n))) return "框的坐标必须是数字。";
  if (box.w <= 0 || box.h <= 0) return "框的宽和高要大于 0。";
  if (
    box.x < 0 ||
    box.y < 0 ||
    box.x > 100 ||
    box.y > 100 ||
    box.x + box.w > 100 ||
    box.y + box.h > 100
  ) {
    return "框要落在图内。坐标用 0 到 100 的百分比。";
  }
  return null;
}

export function parseBoxes(text: string): Box[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new Error("遮挡 json 不是合法的 JSON。");
  }
  if (parsed === null || typeof parsed !== "object" || !("boxes" in parsed)) {
    throw new Error("遮挡 json 要有 boxes 数组。");
  }
  const raw = (parsed as { boxes?: unknown }).boxes;
  if (!Array.isArray(raw)) throw new Error("遮挡 json 要有 boxes 数组。");
  return raw.map((item, index) => {
    if (item === null || typeof item !== "object") {
      throw new Error(`第 ${index + 1} 个框不是对象。`);
    }
    const box = item as Record<string, unknown>;
    const next: Box = {
      cloze: String(box.cloze ?? ""),
      x: Number(box.x),
      y: Number(box.y),
      w: Number(box.w),
      h: Number(box.h),
    };
    const problem = boxError(next);
    if (problem) throw new Error(`第 ${index + 1} 个框：${problem}`);
    return next;
  });
}

/** 同一编号只留最新的一块，按编号排序。 */
export function upsertBox(boxes: readonly Box[], box: Box): Box[] {
  return [...boxes.filter((item) => item.cloze !== box.cloze), box].sort(
    (a, b) => (a.cloze < b.cloze ? -1 : a.cloze > b.cloze ? 1 : 0)
  );
}

export function renderBoxes(boxes: readonly Box[]): string {
  return `${JSON.stringify({ boxes }, null, 2)}\n`;
}

export function embeddedImage(body: string): string | null {
  const wiki = /!\[\[([^\]|#]+?)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/.exec(body);
  if (wiki?.[1]) return wiki[1].trim();
  const markdown = /!\[[^\]]*\]\(([^)\s]+)\)/.exec(body);
  return markdown?.[1]?.trim() ?? null;
}

/** 遮挡卡的正文里有图片嵌入和一行「遮挡 cN」。坐标不在正文里。 */
export function occlusionCloze(body: string): string | null {
  const match = /^遮挡 (c[1-9]\d*)$/m.exec(body);
  if (!match?.[1] || embeddedImage(body) === null) return null;
  return match[1];
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, "&quot;");
}

/**
 * 自包含的 HTML。样式写在文件里，图片用相对路径，不引用外网。
 * reveal 是要揭开的编号；null 表示全部遮住。
 */
export function occlusionHtml(
  imageSrc: string,
  boxes: readonly Box[],
  reveal: string | null
): string {
  const rects = boxes
    .map((box) => {
      const open = reveal !== null && box.cloze === reveal;
      const cls = open ? "box open" : "box";
      return `<div class="${cls}" style="left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%"></div>`;
    })
    .join("\n");
  const title = reveal === null ? "遮挡" : `揭开 ${reveal}`;
  return `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<title>${escapeText(title)}</title>
<style>
body{margin:0;background:#111;color:#eee;font:16px sans-serif}
.stage{position:relative;display:inline-block}
img{max-width:100vw;display:block}
.box{position:absolute;background:#000;border:1px solid #333}
.box.open{background:transparent;border:2px solid #6cf}
</style>
</head>
<body>
<p>${escapeText(title)}</p>
<div class="stage">
<img src="${escapeAttr(imageSrc)}" alt="">
${rects}
</div>
</body>
</html>
`;
}

export interface MediaReport {
  readonly missingJson: readonly string[];
  readonly missingImage: readonly string[];
  readonly invalid: readonly string[];
}

/** 有图没 json、有遮挡 json 没图、json 读不出来。纯函数，不读盘。 */
export function classifyMedia(
  images: readonly string[],
  jsonFiles: readonly { path: string; text: string }[]
): MediaReport {
  const imageByStem = new Map<string, string>();
  for (const image of images) imageByStem.set(imageStem(image), image);
  const jsonByStem = new Map<string, { path: string; text: string }>();
  for (const file of jsonFiles) jsonByStem.set(imageStem(file.path), file);

  const missingJson = images
    .filter((image) => !jsonByStem.has(imageStem(image)))
    .sort();
  const missingImage: string[] = [];
  const invalid: string[] = [];

  for (const file of jsonFiles) {
    const stem = imageStem(file.path);
    const image = imageByStem.get(stem);
    let boxes: Box[] | null = null;
    let failed = false;
    try {
      boxes = parseBoxes(file.text);
    } catch {
      failed = true;
    }
    if (image === undefined) {
      if (!failed && boxes !== null) missingImage.push(file.path);
      continue;
    }
    if (failed) invalid.push(file.path);
  }

  missingImage.sort();
  invalid.sort();
  return { missingJson, missingImage, invalid };
}
