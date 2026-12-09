import assert from "node:assert/strict";
import test from "node:test";
import {
  boxError,
  classifyMedia,
  occlusionCloze,
  occlusionHtml,
  parseBoxes,
  renderBoxes,
  sidecarPath,
  upsertBox,
} from "./occlusion.ts";

test("框写在图片旁边的同名 json，同一编号后来的覆盖先前的", () => {
  assert.equal(sidecarPath("读书/图.png"), "读书/图.json");
  const boxes = upsertBox([{ cloze: "c1", x: 0, y: 0, w: 10, h: 10 }], {
    cloze: "c1",
    x: 10,
    y: 20,
    w: 30,
    h: 15,
  });
  assert.equal(boxes.length, 1);
  assert.equal(boxes[0]?.x, 10);
  const text = renderBoxes(boxes);
  assert.deepEqual(parseBoxes(text), boxes);
});

test("越界的框不接受", () => {
  assert.equal(
    boxError({ cloze: "c0", x: 0, y: 0, w: 10, h: 10 }) !== null,
    true
  );
  assert.equal(
    boxError({ cloze: "c1", x: 90, y: 0, w: 20, h: 10 }) !== null,
    true
  );
  assert.equal(boxError({ cloze: "c1", x: 0, y: 0, w: 100, h: 100 }), null);
});

test("遮挡卡正文不带坐标，HTML 不引用外网", () => {
  const body = "![[图.png]]\n\n遮挡 c1\n";
  assert.equal(occlusionCloze(body), "c1");
  assert.equal(body.includes("10%"), false);
  const html = occlusionHtml(
    "../图.png",
    [{ cloze: "c1", x: 10, y: 20, w: 30, h: 15 }],
    "c1"
  );
  assert.equal(html.includes("http"), false);
  assert.match(html, /class="box open"/);
  assert.match(html, /src="\.\.\/图\.png"/);
});

test("有图没 json、有 json 没图分开报", () => {
  const report = classifyMedia(
    ["图.png", "另.png"],
    [
      {
        path: "图.json",
        text: renderBoxes([{ cloze: "c1", x: 0, y: 0, w: 10, h: 10 }]),
      },
      {
        path: "丢.json",
        text: renderBoxes([{ cloze: "c1", x: 0, y: 0, w: 10, h: 10 }]),
      },
      { path: "别的.json", text: '{"name":1}\n' },
    ]
  );
  assert.deepEqual(report.missingJson, ["另.png"]);
  assert.deepEqual(report.missingImage, ["丢.json"]);
  assert.deepEqual(report.invalid, []);
});
