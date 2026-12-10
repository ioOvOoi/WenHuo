/**
 * 遮挡画框的页面。脚本写在文件里，不引用外网。
 * 百分比与 `wh box` 用手填的是同一份 json（ADR 0046）。
 */

import type { Box } from "./occlusion.ts";

export function percentBox(
  imageWidth: number,
  imageHeight: number,
  x: number,
  y: number,
  w: number,
  h: number,
  cloze: string
): Box {
  const px = (value: number, total: number) =>
    Math.round((value / total) * 1000) / 10;
  const box: Box = {
    cloze,
    x: px(x, imageWidth),
    y: px(y, imageHeight),
    w: px(w, imageWidth),
    h: px(h, imageHeight),
  };
  return {
    ...box,
    x: clamp(box.x),
    y: clamp(box.y),
    w: Math.max(0.1, Math.min(100 - clamp(box.x), box.w)),
    h: Math.max(0.1, Math.min(100 - clamp(box.y), box.h)),
  };
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/** 自包含页面。图片用 data URI，保存请求打到同源的 /save。 */
export function drawPage(dataUri: string, boxes: readonly Box[]): string {
  const initial = JSON.stringify(boxes);
  return `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<title>画框</title>
<style>
body{margin:0;background:#111;color:#eee;font:16px sans-serif}
.stage{position:relative;display:inline-block;cursor:crosshair}
img{max-width:100vw;display:block;user-select:none}
.box{position:absolute;background:rgba(0,0,0,.55);border:1px solid #6cf}
button{margin:8px}
</style>
</head>
<body>
<p>拖拽画矩形。保存写回图片旁边的 json。</p>
<button id="save" type="button">保存</button>
<div class="stage" id="stage">
<img id="pic" alt="" src="${dataUri}">
</div>
<script>
const boxes = ${initial};
const stage = document.getElementById("stage");
const pic = document.getElementById("pic");
let drag = null;
function paint() {
  for (const old of stage.querySelectorAll(".box")) old.remove();
  for (const box of boxes) {
    const node = document.createElement("div");
    node.className = "box";
    node.style.left = box.x + "%";
    node.style.top = box.y + "%";
    node.style.width = box.w + "%";
    node.style.height = box.h + "%";
    stage.appendChild(node);
  }
}
paint();
stage.addEventListener("mousedown", (event) => {
  const rect = pic.getBoundingClientRect();
  drag = { x: event.clientX, y: event.clientY, rect };
});
window.addEventListener("mouseup", (event) => {
  if (!drag) return;
  const rect = drag.rect;
  const x = Math.min(drag.x, event.clientX) - rect.left;
  const y = Math.min(drag.y, event.clientY) - rect.top;
  const w = Math.abs(event.clientX - drag.x);
  const h = Math.abs(event.clientY - drag.y);
  drag = null;
  if (w < 4 || h < 4) return;
  const n = boxes.length + 1;
  boxes.push({
    cloze: "c" + n,
    x: Math.round(x / rect.width * 1000) / 10,
    y: Math.round(y / rect.height * 1000) / 10,
    w: Math.round(w / rect.width * 1000) / 10,
    h: Math.round(h / rect.height * 1000) / 10
  });
  paint();
});
document.getElementById("save").addEventListener("click", () => {
  fetch("/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ boxes }) })
    .then(() => { document.body.insertAdjacentHTML("beforeend", "<p>已写回。</p>"); })
    .catch(() => { document.body.insertAdjacentHTML("beforeend", "<pre>" + JSON.stringify({ boxes }, null, 2) + "</pre>"); });
});
</script>
</body>
</html>
`;
}
