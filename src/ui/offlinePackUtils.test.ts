import assert from "node:assert/strict";
import { test } from "node:test";
import type { Atlas, WordRef } from "../atlas/types";
import {
  buildPackTasks,
  clearAtlasPacks,
  DATA_CACHE,
  estimatePackMb,
  getCachedPack,
  isJsonContentType,
  isOfflineCacheKey,
  MEDIA_CACHE,
  packStorageKey,
  type CachedPackInfo,
} from "./offlinePackUtils";

const makeAtlas = (kind: Atlas["kind"]): Atlas =>
  ({
    id: "word-atlas-open",
    kind,
    audio: (w: WordRef, accent: string) => `/atlas/audio/${accent}/${w.id}.mp3`,
  }) as unknown as Atlas;

const sampleWords: WordRef[] = [
  { id: "w1", word: "library", ipa: "/ˈlaɪbrəri/", zh: "n. perpustakaan", cefr: 0, topic: 0, media: 31, order: 0 },
  { id: "w2", word: "book", ipa: "/bʊk/", zh: "n. buku", cefr: 0, topic: 0, media: 31, order: 120 },
];

test("cache names match service worker atlas-v3 caches", () => {
  assert.equal(DATA_CACHE, "atlas-v3-data");
  assert.equal(MEDIA_CACHE, "atlas-v3-media");
});

test("buildPackTasks includes translation index and chunks in id mode, but not in zh mode", () => {
  const openAtlas = makeAtlas("open");
  const idTasks = buildPackTasks({
    atlas: openAtlas,
    chunks: [0, 1],
    words: sampleWords,
    accent: "uk",
    lang: "id",
    atlasBase: "/atlas",
  });
  assert.deepEqual(idTasks, [
    { url: "/atlas/index.json", kind: "data" },
    { url: "/atlas/entries/0.json", kind: "data" },
    { url: "/atlas/entries/1.json", kind: "data" },
    { url: "/atlas/i18n/id/index.json", kind: "data" },
    { url: "/atlas/i18n/id/entries/0.json", kind: "data" },
    { url: "/atlas/i18n/id/entries/1.json", kind: "data" },
    { url: "/atlas/audio/uk/w1.mp3", kind: "media" },
    { url: "/atlas/audio/uk/w2.mp3", kind: "media" },
  ]);

  const zhTasks = buildPackTasks({
    atlas: openAtlas,
    chunks: [0, 1],
    words: sampleWords,
    accent: "us",
    lang: "zh",
    atlasBase: "/atlas",
  });
  assert.deepEqual(zhTasks, [
    { url: "/atlas/index.json", kind: "data" },
    { url: "/atlas/entries/0.json", kind: "data" },
    { url: "/atlas/entries/1.json", kind: "data" },
    { url: "/atlas/audio/us/w1.mp3", kind: "media" },
    { url: "/atlas/audio/us/w2.mp3", kind: "media" },
  ]);
});

test("buildPackTasks only queues media for private catalogs", () => {
  const privAtlas = makeAtlas("private");
  const tasks = buildPackTasks({
    atlas: privAtlas,
    chunks: [],
    words: sampleWords,
    accent: "uk",
    lang: "id",
    atlasBase: "/atlas",
  });
  assert.deepEqual(tasks, [
    { url: "/atlas/audio/uk/w1.mp3", kind: "media" },
    { url: "/atlas/audio/uk/w2.mp3", kind: "media" },
  ]);
});

test("estimatePackMb counts translation index and chunks in id mode", () => {
  const zhMb = estimatePackMb({ kind: "open", lang: "zh", chunkCount: 5, audioCount: 100 });
  const idMb = estimatePackMb({ kind: "open", lang: "id", chunkCount: 5, audioCount: 100 });
  assert.ok(idMb > zhMb, `expected id estimate (${idMb}) > zh estimate (${zhMb})`);
  assert.equal(estimatePackMb({ kind: "private", lang: "id", chunkCount: 0, audioCount: 0 }), 0.1);
});

test("cached pack state is scoped by language and ignores legacy language-less records", () => {
  const idKey = packStorageKey("word-atlas-open", "id", "A1");
  const packs: Record<string, CachedPackInfo> = {
    [idKey]: { accent: "uk", lang: "id", at: 1, cached: 10, total: 10 },
    "word-atlas-open:A2": { accent: "uk", at: 1, cached: 10, total: 10 },
  };

  assert.equal(getCachedPack(packs, "word-atlas-open", "id", "A1")?.accent, "uk");
  assert.equal(getCachedPack(packs, "word-atlas-open", "zh", "A1"), undefined);
  assert.equal(getCachedPack(packs, "word-atlas-open", "id", "A2"), undefined);
  assert.equal(getCachedPack(packs, "word-atlas-open", "zh", "A2"), undefined);
});

test("clearAtlasPacks removes all languages and legacy records for the active atlas only", () => {
  const packs: Record<string, CachedPackInfo> = {
    "word-atlas-open:id:A1": { accent: "uk", lang: "id", at: 1, cached: 10, total: 10 },
    "word-atlas-open:zh:A1": { accent: "us", lang: "zh", at: 2, cached: 10, total: 10 },
    "word-atlas-open:B1": { accent: "uk", at: 3, cached: 10, total: 10 },
    "other-atlas:id:A1": { accent: "uk", lang: "id", at: 4, cached: 5, total: 5 },
  };

  const cleared = clearAtlasPacks(packs, "word-atlas-open");
  assert.deepEqual(Object.keys(cleared), ["other-atlas:id:A1"]);
});

test("isOfflineCacheKey matches data and media caches only", () => {
  assert.equal(isOfflineCacheKey("atlas-v3-data"), true);
  assert.equal(isOfflineCacheKey("atlas-v3-media"), true);
  assert.equal(isOfflineCacheKey("atlas-v2-data"), true);
  assert.equal(isOfflineCacheKey("atlas-v3-shell"), false);
  assert.equal(isOfflineCacheKey("other-cache"), false);
});

test("isJsonContentType accepts JSON and rejects HTML or empty types", () => {
  assert.equal(isJsonContentType("application/json"), true);
  assert.equal(isJsonContentType("application/json; charset=utf-8"), true);
  assert.equal(isJsonContentType("text/html; charset=utf-8"), false);
  assert.equal(isJsonContentType(null), false);
  assert.equal(isJsonContentType(""), false);
});
