import assert from "node:assert/strict";
import { test } from "node:test";
import { fmtNum, getLang, locale, readStoredLang, setLang, t, translate } from "./index";

test("defaults to id when imported in Node without browser globals", () => {
  assert.equal(getLang(), "id");
  assert.equal(t("今日"), "Hari ini");
});

test("zh mode returns the original Chinese key", () => {
  assert.equal(translate("zh", "今日"), "今日");
  setLang("zh");
  try {
    assert.equal(t("今日"), "今日");
  } finally {
    setLang("id");
  }
});

test("replaces named placeholders in both id and zh modes", () => {
  assert.equal(translate("id", "已导出 {n} 个词（Anki CSV）", { n: 12 }), "12 kata diekspor (Anki CSV)");
  assert.equal(translate("zh", "已导出 {n} 个词（Anki CSV）", { n: 12 }), "已导出 12 个词（Anki CSV）");
});

test("returns the original Chinese key when translation is missing", () => {
  assert.equal(translate("id", "未收录的文案"), "未收录的文案");
  assert.equal(translate("id", "还有 {n} 个未收录词", { n: 3 }), "还有 3 个未收录词");
});

test("locale and fmtNum follow active language", () => {
  setLang("id");
  assert.equal(locale(), "id-ID");
  assert.equal(fmtNum(7298), "7.298");

  setLang("zh");
  try {
    assert.equal(locale(), "zh-CN");
    assert.equal(fmtNum(7298), "7,298");
  } finally {
    setLang("id");
  }
});

test("readStoredLang reads only valid lang persisted in localStorage", () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  let stored: string | null = null;
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: { getItem: () => stored },
  };
  try {
    assert.equal(readStoredLang(), null);
    stored = JSON.stringify({ lang: "zh" });
    assert.equal(readStoredLang(), "zh");
    stored = JSON.stringify({ lang: "id" });
    assert.equal(readStoredLang(), "id");
    stored = JSON.stringify({ lang: "en" });
    assert.equal(readStoredLang(), null);
  } finally {
    (globalThis as unknown as { window?: unknown }).window = prevWin;
  }
});
