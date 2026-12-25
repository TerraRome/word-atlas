import assert from "node:assert/strict";
import { test } from "node:test";
import { wrapCanvasText } from "./share";

/** Deterministic measureText stub: 10px per character. */
const fakeCtx = {
  measureText: (text: string) => ({ width: Array.from(text).length * 10 }) as TextMetrics,
};

test("wrapCanvasText wraps Latin/Indonesian text by word without splitting words", () => {
  const lines = wrapCanvasText(fakeCtx, "Kosakata IELTS lewat gambar yang rapi", 150);
  assert.deepEqual(lines, ["Kosakata IELTS", "lewat gambar", "yang rapi"]);
});

test("wrapCanvasText wraps Chinese text by character", () => {
  const lines = wrapCanvasText(fakeCtx, "正处在英语词汇启航阶段，先把最常用的核心星辰点亮。", 80);
  assert.deepEqual(lines, [
    "正处在英语词汇启",
    "航阶段，先把最常",
    "用的核心星辰点亮",
    "。",
  ]);
});

test("wrapCanvasText breaks a single word wider than maxWidth", () => {
  const lines = wrapCanvasText(fakeCtx, "kata supercalifragilistic akhir", 100);
  assert.deepEqual(lines, ["kata", "supercalif", "ragilistic", "akhir"]);
  for (const line of lines) {
    assert.ok(fakeCtx.measureText(line).width <= 100, `line "${line}" exceeded maxWidth`);
  }
});

test("wrapCanvasText returns empty array for empty or whitespace-only text", () => {
  assert.deepEqual(wrapCanvasText(fakeCtx, "", 100), []);
  assert.deepEqual(wrapCanvasText(fakeCtx, "   \t  ", 100), []);
});
