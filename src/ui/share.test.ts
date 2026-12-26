import assert from "node:assert/strict";
import { test } from "node:test";
import { layoutWordCardText, wrapCanvasText } from "./share";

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

/** Width stub that approximates proportional font metrics (~0.58 * fontSize per char). */
function makeCardCtx() {
  const ctx = {
    font: "",
    measureText(text: string) {
      const m = this.font.match(/(\d+)px/);
      const px = m ? Number(m[1]) : 36;
      const charW = px * 0.58;
      return { width: Array.from(text).length * charW } as TextMetrics;
    },
  };
  return ctx;
}

const CARD_OPTS = { pad: 72, art: 936, startY: 1056, footerY: 1320 };

test("layoutWordCardText wraps long Indonesian meanings to at most 2 lines aligned after POS and avoids overlapping example or footer", () => {
  const ctx = makeCardCtx();
  const layout = layoutWordCardText(
    ctx,
    {
      senses: [
        { pos: "adj.", zh: "sangat berpengaruh dan menentukan arah perkembangan situasi secara menyeluruh", en: "" },
        { pos: "adj.", zh: "bersifat mendasar serta tidak tergantikan dalam kehidupan sehari-hari", en: "" },
      ],
      ex: [
        {
          en: "Comprehensive international cooperation remains absolutely indispensable for addressing the multifaceted environmental challenges facing coastal communities around the world today.",
          zh: "Kerja sama internasional yang menyeluruh tetap sangat penting untuk mengatasi berbagai tantangan lingkungan yang dihadapi masyarakat pesisir di seluruh dunia saat ini.",
        },
      ],
    },
    "id",
    CARD_OPTS,
  );

  assert.equal(layout.meaningLines.length, 2, "long meaning must wrap to at most 2 lines");
  assert.ok(layout.meaningX > layout.posX, "meaning lines must align after POS label");
  assert.ok(layout.meaningLines[1].endsWith("…"), "truncated 2nd meaning line should end with ellipsis");
  const meaningBottomY = layout.posY + layout.meaningLineHeight;
  assert.ok(layout.exEnY >= meaningBottomY + 50, "example must not overlap 2nd meaning line");

  const lastBaseline =
    layout.exZhLines.length > 0
      ? layout.exZhY + (layout.exZhLines.length - 1) * layout.exZhLineHeight
      : layout.exEnY + (layout.exEnLines.length - 1) * layout.exEnLineHeight;
  assert.ok(lastBaseline <= CARD_OPTS.footerY - 18, `last baseline ${lastBaseline} must stay clear of footer ${CARD_OPTS.footerY}`);
});

test("layoutWordCardText keeps single-line Chinese layout identical to before", () => {
  const ctx = makeCardCtx();
  const layout = layoutWordCardText(
    ctx,
    {
      senses: [
        { pos: "n.", zh: "图书馆", en: "" },
        { pos: "n.", zh: "藏书室", en: "" },
      ],
      ex: [{ en: "I borrowed a book from the library.", zh: "我从图书馆借了一本书。" }],
    },
    "zh",
    CARD_OPTS,
  );

  assert.deepEqual(layout.meaningLines, ["图书馆；藏书室"]);
  assert.equal(layout.exEnY, CARD_OPTS.startY + 76, "single-line Chinese example Y must remain unchanged");
  assert.equal(layout.exEnLines.length, 1);
  assert.equal(layout.exZhLines.length, 1);
});
