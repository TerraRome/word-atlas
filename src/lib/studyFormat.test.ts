import assert from "node:assert/strict";
import { test } from "node:test";
import { setLang } from "./i18n";
import { formatGreeting, formatTodayDate, formatWeekdayNarrow } from "./studyFormat";

test("formatTodayDate formats date with Intl for id-ID and zh-CN", () => {
  const sat = new Date(2026, 11, 26); // 26 Dec 2026 (Saturday)
  assert.equal(formatTodayDate(sat, "id-ID"), "Sabtu, 26 Desember");
  assert.equal(formatTodayDate(sat, "zh-CN"), "12月26日星期六");
});

test("formatWeekdayNarrow returns localized single-character weekday labels", () => {
  const days = Array.from({ length: 7 }, (_, i) => new Date(2026, 11, 20 + i)); // Sun..Sat
  assert.deepEqual(
    days.map((d) => formatWeekdayNarrow(d, "id-ID")),
    ["M", "S", "S", "R", "K", "J", "S"],
  );
  assert.deepEqual(
    days.map((d) => formatWeekdayNarrow(d, "zh-CN")),
    ["日", "一", "二", "三", "四", "五", "六"],
  );
});

test("formatGreeting returns localized full-sentence greeting for each time of day", () => {
  setLang("id");
  assert.equal(formatGreeting(0), "Sudah larut, penjelajah.");
  assert.equal(formatGreeting(4), "Sudah larut, penjelajah.");
  assert.equal(formatGreeting(5), "Selamat pagi, penjelajah.");
  assert.equal(formatGreeting(10), "Selamat pagi, penjelajah.");
  assert.equal(formatGreeting(11), "Selamat siang, penjelajah.");
  assert.equal(formatGreeting(13), "Selamat siang, penjelajah.");
  assert.equal(formatGreeting(14), "Selamat sore, penjelajah.");
  assert.equal(formatGreeting(17), "Selamat sore, penjelajah.");
  assert.equal(formatGreeting(18), "Selamat malam, penjelajah.");
  assert.equal(formatGreeting(23), "Selamat malam, penjelajah.");

  setLang("zh");
  try {
    assert.equal(formatGreeting(2), "夜深了，探索者。");
    assert.equal(formatGreeting(8), "早上好，探索者。");
    assert.equal(formatGreeting(12), "中午好，探索者。");
    assert.equal(formatGreeting(15), "下午好，探索者。");
    assert.equal(formatGreeting(20), "晚上好，探索者。");
  } finally {
    setLang("id");
  }
});
