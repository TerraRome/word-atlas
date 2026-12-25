import assert from "node:assert/strict";
import { test } from "node:test";
import { setLang } from "../lib/i18n";
import { formatInterval, isMastered, preview, Rating, review } from "./srs";

const DAY = 86400000;

test("a new card answered Good is scheduled soon, Again sooner", () => {
  const now = Date.UTC(2026, 9, 25);
  const p = preview(undefined, now);
  assert.ok(p[Rating.Again] < p[Rating.Good]);
  assert.ok(p[Rating.Good] <= p[Rating.Easy]);
  const c = review(undefined, Rating.Good, now);
  assert.equal(c.reps, 1);
  assert.equal(c.seen, now);
});

test("repeated successful reviews grow stability until mastered", () => {
  let now = Date.UTC(2026, 9, 25);
  let c = review(undefined, Rating.Good, now);
  for (let i = 0; i < 8 && !isMastered(c); i++) {
    now = Math.max(c.due, now + DAY);
    c = review(c, Rating.Good, now);
  }
  assert.ok(isMastered(c), `stability ${c.s}`);
});

test("a lapse resets progress and counts the lapse", () => {
  let now = Date.UTC(2026, 9, 25);
  let c = review(undefined, Rating.Good, now);
  for (let i = 0; i < 5; i++) {
    now = Math.max(c.due, now + DAY);
    c = review(c, Rating.Good, now);
  }
  const before = c.s;
  c = review(c, Rating.Again, c.due);
  assert.equal(c.lapses, 1);
  assert.ok(c.s < before);
  assert.equal(isMastered(c), false);
});

test("formatInterval formats durations in Indonesian and Chinese", () => {
  setLang("id");
  assert.equal(formatInterval(10_000), "<1 menit");
  assert.equal(formatInterval(5 * 60_000), "5 menit");
  assert.equal(formatInterval(3 * 3_600_000), "3 jam");
  assert.equal(formatInterval(7 * DAY), "7 hari");
  assert.equal(formatInterval(90 * DAY), "3 bulan");
  assert.equal(formatInterval(548 * DAY), "1,5 tahun");

  setLang("zh");
  try {
    assert.equal(formatInterval(10_000), "<1分");
    assert.equal(formatInterval(5 * 60_000), "5分");
    assert.equal(formatInterval(3 * 3_600_000), "3小时");
    assert.equal(formatInterval(7 * DAY), "7天");
    assert.equal(formatInterval(90 * DAY), "3个月");
    assert.equal(formatInterval(548 * DAY), "1.5年");
  } finally {
    setLang("id");
  }
});
