import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, dayKey, daysBetween, isDay, parseDay, startOfDay } from "./day.ts";

test("dayKey 用本地时区，不是 UTC", () => {
  const at = new Date(2026, 0, 2, 3, 4, 5).getTime();
  assert.equal(dayKey(at), "2026-01-02");
});

test("dayKey 补零", () => {
  assert.equal(dayKey(new Date(2026, 8, 9).getTime()), "2026-09-09");
});

test("isDay 拒掉不存在的日子", () => {
  assert.equal(isDay("2026-02-28"), true);
  assert.equal(isDay("2025-02-29"), false);
  assert.equal(isDay("2026-13-01"), false);
  assert.equal(isDay("2026-1-01"), false);
});

test("parseDay 对非法日期抛错，且错误里带原值", () => {
  assert.throws(() => parseDay("2025-02-30"), /不是有效日期：2025-02-30/);
  assert.throws(() => parseDay("20260101"), /YYYY-MM-DD/);
});

test("addDays 跨月跨年", () => {
  assert.equal(addDays("2026-01-31", 1), "2026-02-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

test("addDays 穿过闰日", () => {
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});

test("daysBetween 对称", () => {
  assert.equal(daysBetween("2026-01-01", "2026-01-11"), 10);
  assert.equal(daysBetween("2026-01-11", "2026-01-01"), -10);
});

test("daysBetween 跨夏令时也不飘", () => {
  // 若用毫秒差直接除，会在有 DST 的时区上算出 0.958 天。
  assert.equal(daysBetween("2026-03-07", "2026-03-09"), 2);
});

test("startOfDay 落到当天零点", () => {
  const at = new Date(2026, 4, 5, 23, 59, 59, 999).getTime();
  assert.equal(startOfDay(at), new Date(2026, 4, 5).getTime());
});
