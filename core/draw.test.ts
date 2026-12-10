import assert from "node:assert/strict";
import test from "node:test";
import { drawPage, percentBox } from "./draw.ts";

test("像素换成百分比，并夹在画面里", () => {
  assert.deepEqual(percentBox(200, 100, 20, 10, 40, 20, "c1"), {
    cloze: "c1",
    x: 10,
    y: 10,
    w: 20,
    h: 20,
  });
});

test("画框页不引用外网", () => {
  const html = drawPage("data:image/png;base64,AAAA", []);
  assert.equal(html.includes("http"), false);
  assert.equal(html.includes("/save"), true);
  assert.equal(html.includes("<script"), true);
});
