import assert from "node:assert/strict";
import { test } from "node:test";
import { getLang, setLang, t, translate } from "./index";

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
