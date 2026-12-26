import assert from "node:assert/strict";
import { test } from "node:test";
import type { CardState } from "./srs";

// Import the store before defining window so its listener block stays off.
const { store, importBackup } = await import("./store");

const map = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = { setTimeout: () => 0, clearTimeout: () => {} };
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
  setItem: (k: string, v: string) => void map.set(k, v),
  removeItem: (k: string) => void map.delete(k),
};

const card: CardState = { due: 1, s: 2, d: 5, el: 0, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2, seen: 1 };

test("a backup whose inner progress.version is unsupported is rejected, not silently wiped", () => {
  store.useDataset("word-atlas-open");
  store.progress((p) => ({ ...p, cards: { keep: card } }));

  const backup = JSON.stringify({
    app: "word-atlas",
    version: 2,
    progress: { version: 1, datasetId: "word-atlas-open", cards: { keep: card } },
    settings: {},
  });
  const res = importBackup(backup);

  assert.equal(res.ok, false, "an unreadable backup must not report success");
  assert.deepEqual(Object.keys(store.get().progress.cards), ["keep"], "existing progress must survive a rejected import");
});

test("imports an old backup without lang and defaults lang to id while preserving cards and other settings", () => {
  store.useDataset("word-atlas-open");
  const backup = JSON.stringify({
    app: "word-atlas",
    version: 2,
    progress: { version: 2, datasetId: "word-atlas-open", cards: { restored: card }, bookmarks: ["restored"] },
    settings: { dailyNew: 20, accent: "us", theme: "light" },
  });
  const res = importBackup(backup);

  assert.deepEqual(res, { ok: true, cards: 1 });
  assert.deepEqual(Object.keys(store.get().progress.cards), ["restored"]);
  assert.deepEqual(store.get().progress.bookmarks, ["restored"]);
  assert.equal(store.get().settings.lang, "id");
  assert.equal(store.get().settings.dailyNew, 20);
  assert.equal(store.get().settings.accent, "us");
  assert.equal(store.get().settings.theme, "light");
});

test("importBackup preserves current device lang while importing other settings", () => {
  store.useDataset("word-atlas-open");
  store.settings({ lang: "zh", dailyNew: 10, accent: "uk", theme: "dark" });

  const fromIdBackup = JSON.stringify({
    app: "word-atlas",
    version: 2,
    progress: { version: 2, datasetId: "word-atlas-open", cards: { c1: card } },
    settings: { lang: "id", dailyNew: 25, accent: "us", theme: "light" },
  });
  const r1 = importBackup(fromIdBackup);
  assert.deepEqual(r1, { ok: true, cards: 1 });
  assert.equal(store.get().settings.lang, "zh", "current zh lang must be preserved");
  assert.equal(store.get().settings.dailyNew, 25);
  assert.equal(store.get().settings.accent, "us");
  assert.equal(store.get().settings.theme, "light");

  store.settings({ lang: "id" });
  const fromZhBackup = JSON.stringify({
    app: "word-atlas",
    version: 2,
    progress: { version: 2, datasetId: "word-atlas-open", cards: { c2: card } },
    settings: { lang: "zh", dailyNew: 15, accent: "uk", theme: "dark" },
  });
  const r2 = importBackup(fromZhBackup);
  assert.deepEqual(r2, { ok: true, cards: 1 });
  assert.equal(store.get().settings.lang, "id", "current id lang must be preserved");
  assert.equal(store.get().settings.dailyNew, 15);
  assert.equal(store.get().settings.accent, "uk");
  assert.equal(store.get().settings.theme, "dark");
});
