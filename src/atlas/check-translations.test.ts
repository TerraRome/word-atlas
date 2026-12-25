import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { buildI18nData, checkTranslations, fingerprint } from "../../scripts/i18n-data-lib.mjs";

const tempDirs: string[] = [];

function makeFixture(translations: Record<string, unknown> | null = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-i18n-test-"));
  tempDirs.push(dir);

  const entries = [
    {
      id: "library",
      w: "library",
      uk: "/ˈlaɪbrəri/",
      us: "/ˈlaɪbreri/",
      senses: [
        { pos: "n.", zh: "图书馆；藏书室", en: "A place where people read or borrow books." },
        { pos: "n.", zh: "资料库；收藏", en: "An organised collection of books or recordings." },
      ],
      ex: [
        { en: "I borrowed three books from the library.", zh: "我从图书馆借了三本书。" },
      ],
      col: ["public library｜公共图书馆", "library card｜借书证"],
      fam: [],
      syn: [],
      ant: [],
      tip: "library是借阅书籍的图书馆。",
      cefr: "A1",
      topic: "education",
      note: "",
      m: 31,
    },
    {
      id: "mid-day",
      w: "mid-day",
      uk: "/ˌmɪdˈdeɪ/",
      us: "/ˌmɪdˈdeɪ/",
      senses: [{ pos: "n.", zh: "中午；正午", en: "The middle of the day." }],
      ex: [{ en: "We stopped for lunch at mid-day.", zh: "中午我们停下来吃午饭。" }],
      col: ["at mid-day｜在中午"],
      fam: [],
      syn: [],
      ant: [],
      tip: "现代英语通常写midday。",
      cefr: "A2",
      topic: "daily",
      note: "可用的连字符变体。",
      m: 31,
    },
  ];

  const index = {
    id: "word-atlas-open",
    name: "Word Atlas",
    count: 2,
    examples: 2,
    illustrated: 2,
    chunk: 100,
    topics: [
      ["education", "教育"],
      ["daily", "日常"],
    ],
    cefr: ["A1", "A2"],
    words: [
      ["library", "library", "n. 图书馆；藏书室", "/ˈlaɪbrəri/", 0, 0, 31, "n. 资料库；收藏"],
      ["mid-day", "mid-day", "n. 中午；正午", "/ˌmɪdˈdeɪ/", 1, 1, 31, ""],
    ],
  };

  fs.mkdirSync(path.join(dir, "public/atlas/entries"), { recursive: true });
  fs.writeFileSync(path.join(dir, "public/atlas/index.json"), JSON.stringify(index));
  fs.writeFileSync(path.join(dir, "public/atlas/entries/0.json"), JSON.stringify(entries));

  if (translations !== null) {
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(translations, null, 2));
  }

  return { dir, entries };
}

function validLibraryTr(entry: Record<string, unknown>) {
  return {
    src: fingerprint(entry),
    senses: ["perpustakaan; ruang baca (untuk meminjam buku)", "koleksi; arsip; pustaka"],
    ex: ["Saya meminjam tiga buku dari perpustakaan."],
    col: ["perpustakaan umum", "kartu perpustakaan"],
    tip: "library untuk meminjam buku; toko buku disebut bookshop.",
  };
}

function validMidDayTr(entry: Record<string, unknown>) {
  return {
    src: fingerprint(entry),
    senses: ["tengah hari; siang hari"],
    ex: ["Kami berhenti untuk makan siang pada tengah hari."],
    col: ["pada tengah hari"],
    tip: "Dalam bahasa Inggris modern biasanya ditulis midday.",
    note: "Varian dengan tanda hubung yang masih dipakai; kini umumnya ditulis midday.",
    flag: "Cek apakah perlu padanan ketiga",
  };
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("buildI18nData & checkTranslations", () => {
  it("passes on valid partial translations, reports untranslated and flagged counts, and is deterministic", () => {
    const { dir, entries } = makeFixture();
    const tr = { library: validLibraryTr(entries[0]) };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));

    buildI18nData(dir);
    const index1 = fs.readFileSync(path.join(dir, "public/atlas/i18n/id/index.json"), "utf8");
    const chunk1 = fs.readFileSync(path.join(dir, "public/atlas/i18n/id/entries/0.json"), "utf8");

    // Re-running produces byte-for-byte identical output
    buildI18nData(dir);
    assert.equal(fs.readFileSync(path.join(dir, "public/atlas/i18n/id/index.json"), "utf8"), index1);
    assert.equal(fs.readFileSync(path.join(dir, "public/atlas/i18n/id/entries/0.json"), "utf8"), chunk1);

    const parsedIndex = JSON.parse(index1);
    assert.deepEqual(parsedIndex.library, [
      "n. perpustakaan; ruang baca (untuk meminjam buku)",
      "n. koleksi; arsip; pustaka",
      1,
    ]);
    assert.deepEqual(parsedIndex["mid-day"], ["n. The middle of the day.", "", 0]);

    const res = checkTranslations(dir);
    assert.equal(res.ok, true);
    assert.equal(res.total, 2);
    assert.equal(res.translated, 1);
    assert.equal(res.untranslated, 1);
    assert.equal(res.flagged, 0);

    // --final fails when untranslated > 0
    const finalRes = checkTranslations(dir, { final: true });
    assert.equal(finalRes.ok, false);
    assert.ok(finalRes.errors.some((e: string) => e.includes("untranslated")));
  });

  it("reports flagged count and passes --final when all words are translated", () => {
    const { dir, entries } = makeFixture();
    const tr = {
      library: validLibraryTr(entries[0]),
      "mid-day": validMidDayTr(entries[1]),
    };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));
    buildI18nData(dir);

    const res = checkTranslations(dir, { final: true });
    assert.equal(res.ok, true, res.errors.join("\n"));
    assert.equal(res.untranslated, 0);
    assert.equal(res.flagged, 1);
    assert.deepEqual(res.flaggedWords, [{ id: "mid-day", flag: "Cek apakah perlu padanan ketiga" }]);
  });

  it("fails on empty fields (sense, example, collocation, tip, required note)", () => {
    const { dir, entries } = makeFixture();
    const tr = {
      library: {
        ...validLibraryTr(entries[0]),
        ex: ["   "],
        tip: "",
      },
      "mid-day": {
        ...validMidDayTr(entries[1]),
        note: "",
      },
    };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));
    buildI18nData(dir);

    const res = checkTranslations(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e: string) => e.includes("empty-field") && e.includes("library")));
    assert.ok(res.errors.some((e: string) => e.includes("empty-field") && e.includes("mid-day")));
  });

  it("fails on Chinese characters in translated fields", () => {
    const { dir, entries } = makeFixture();
    const tr = {
      library: {
        ...validLibraryTr(entries[0]),
        tip: "library adalah 图书馆 untuk meminjam buku.",
      },
    };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));
    buildI18nData(dir);

    const res = checkTranslations(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e: string) => e.includes("chinese-text")));
  });

  it("fails when sense equivalents count is outside 1-3 (ignoring parenthetical note)", () => {
    const { dir, entries } = makeFixture();
    const tr = {
      library: {
        ...validLibraryTr(entries[0]),
        senses: ["satu; dua; tiga; empat", "koleksi"],
      },
    };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));
    buildI18nData(dir);

    const res = checkTranslations(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e: string) => e.includes("sense-count")));
  });

  it("fails when senses, examples, or collocations array lengths differ from source", () => {
    const { dir, entries } = makeFixture();
    const tr = {
      library: {
        ...validLibraryTr(entries[0]),
        senses: ["perpustakaan"],
        col: ["perpustakaan umum"],
      },
    };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));
    buildI18nData(dir);

    const res = checkTranslations(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e: string) => e.includes("length-mismatch") && e.includes("senses")));
    assert.ok(res.errors.some((e: string) => e.includes("length-mismatch") && e.includes("col")));
  });

  it("fails on stale fingerprint", () => {
    const { dir, entries } = makeFixture();
    const tr = {
      library: {
        ...validLibraryTr(entries[0]),
        src: "000000000000",
      },
    };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));
    buildI18nData(dir);

    const res = checkTranslations(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e: string) => e.includes("stale-fingerprint")));
  });

  it("fails on unknown word id", () => {
    const { dir, entries } = makeFixture();
    const tr = {
      library: validLibraryTr(entries[0]),
      "does-not-exist": validLibraryTr(entries[0]),
    };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));
    buildI18nData(dir);

    const res = checkTranslations(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e: string) => e.includes("unknown-id") && e.includes("does-not-exist")));
  });

  it("fails on missing or stale generated files", () => {
    const { dir, entries } = makeFixture();
    const tr = { library: validLibraryTr(entries[0]) };
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data/translations/id/0.json"), JSON.stringify(tr, null, 2));

    // Missing generated files
    const missing = checkTranslations(dir);
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((e: string) => e.includes("missing-generated")));

    // Build then tamper with generated file -> stale
    buildI18nData(dir);
    fs.writeFileSync(path.join(dir, "public/atlas/i18n/id/index.json"), "{}");
    const stale = checkTranslations(dir);
    assert.equal(stale.ok, false);
    assert.ok(stale.errors.some((e: string) => e.includes("stale-generated")));
  });
});
