import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLocalizedAtlas, localizeEntry, localizeWordRefs, type IdChunkFile, type IdIndexFile } from "./localize";
import type { Entry, IndexFile } from "./types";

const HAN_RE = /[\u4e00-\u9fff]/;

const SAMPLE_INDEX: IndexFile = {
  id: "word-atlas-open",
  name: "Word Atlas",
  count: 2,
  examples: 3,
  illustrated: 2,
  chunk: 100,
  topics: [
    ["education", "教育"],
    ["health", "健康"],
  ],
  cefr: ["A1", "A2"],
  words: [
    ["library", "library", "n. 图书馆；藏书室", "/ˈlaɪbrəri/", 0, 0, 31, "n. 资料库；收藏"],
    ["hospital", "hospital", "n. 医院", "/ˈhɒspɪtl/", 0, 1, 31, ""],
  ],
};

const SAMPLE_ENTRIES: Entry[] = [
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
      { en: "Public libraries support lifelong learning.", zh: "公共图书馆支持终身学习。" },
    ],
    col: ["public library｜公共图书馆", "library card｜借书证"],
    fam: ["librarian (n.)"],
    syn: [],
    ant: [],
    tip: "library是借阅书籍的图书馆。",
    cefr: "A1",
    topic: "education",
    note: "Catatan asli Mandarin。",
    m: 31,
  },
  {
    id: "hospital",
    w: "hospital",
    uk: "/ˈhɒspɪtl/",
    us: "/ˈhɑːspɪtl/",
    senses: [{ pos: "n.", zh: "医院", en: "A place where ill people receive medical treatment." }],
    ex: [{ en: "She works at the local hospital.", zh: "她在当地医院工作。" }],
    col: ["public hospital｜公立医院"],
    fam: [],
    syn: [],
    ant: [],
    tip: "英式in hospital。",
    cefr: "A1",
    topic: "health",
    note: "Catatan Mandarin untuk hospital。",
    m: 31,
  },
];

const SAMPLE_ID_INDEX: IdIndexFile = {
  library: ["n. perpustakaan; ruang baca", "n. koleksi; arsip", 1],
  hospital: ["n. A place where ill people receive medical treatment.", "", 0],
};

const SAMPLE_ID_CHUNK: IdChunkFile = {
  library: {
    senses: ["perpustakaan; ruang baca", "koleksi; arsip"],
    ex: [
      "Saya meminjam tiga buku dari perpustakaan.",
      "Perpustakaan umum mendukung pembelajaran sepanjang hayat.",
    ],
    col: ["perpustakaan umum", "kartu perpustakaan"],
    tip: "library untuk meminjam buku; toko buku disebut bookshop.",
    note: "Catatan penggunaan untuk library.",
  },
};

describe("localizeWordRefs", () => {
  it("preserves Chinese meanings and marks translated=true in zh mode", () => {
    const refs = localizeWordRefs(SAMPLE_INDEX.words, "zh", null);
    assert.equal(refs[0].zh, "n. 图书馆；藏书室");
    assert.equal(refs[0].more, "n. 资料库；收藏");
    assert.equal(refs[0].translated, true);
    assert.equal(refs[1].zh, "n. 医院");
    assert.equal(refs[1].more, undefined);
    assert.equal(refs[1].translated, true);
  });

  it("uses Indonesian for translated words and English fallback for untranslated words in id mode", () => {
    const refs = localizeWordRefs(SAMPLE_INDEX.words, "id", SAMPLE_ID_INDEX);
    assert.equal(refs[0].zh, "n. perpustakaan; ruang baca");
    assert.equal(refs[0].more, "n. koleksi; arsip");
    assert.equal(refs[0].translated, true);
    assert.equal(refs[1].zh, "n. A place where ill people receive medical treatment.");
    assert.equal(refs[1].more, undefined);
    assert.equal(refs[1].translated, false);
  });

  it("never leaks Chinese in id mode when idIndex is unavailable", () => {
    const refs = localizeWordRefs(SAMPLE_INDEX.words, "id", null);
    for (const ref of refs) {
      assert.equal(HAN_RE.test(ref.zh), false);
      assert.equal(HAN_RE.test(ref.more ?? ""), false);
      assert.equal(ref.translated, false);
    }
  });
});

describe("localizeEntry", () => {
  it("returns original entry unchanged in zh mode", () => {
    const out = localizeEntry(SAMPLE_ENTRIES[0], "zh", SAMPLE_ID_CHUNK.library);
    assert.deepEqual(out, SAMPLE_ENTRIES[0]);
  });

  it("applies Indonesian translation to senses, examples, collocations, tip and note in id mode", () => {
    const out = localizeEntry(SAMPLE_ENTRIES[0], "id", SAMPLE_ID_CHUNK.library);
    assert.deepEqual(out.senses, [
      { pos: "n.", zh: "perpustakaan; ruang baca", en: "A place where people read or borrow books." },
      { pos: "n.", zh: "koleksi; arsip", en: "An organised collection of books or recordings." },
    ]);
    assert.deepEqual(out.ex, [
      { en: "I borrowed three books from the library.", zh: "Saya meminjam tiga buku dari perpustakaan." },
      { en: "Public libraries support lifelong learning.", zh: "Perpustakaan umum mendukung pembelajaran sepanjang hayat." },
    ]);
    assert.deepEqual(out.col, ["public library｜perpustakaan umum", "library card｜kartu perpustakaan"]);
    assert.equal(out.tip, "library untuk meminjam buku; toko buku disebut bookshop.");
    assert.equal(out.note, "Catatan penggunaan untuk library.");
    assert.equal(HAN_RE.test(JSON.stringify(out)), false);
  });

  it("falls back to English senses and hides Chinese examples, collocations, tip and note when untranslated in id mode", () => {
    const out = localizeEntry(SAMPLE_ENTRIES[1], "id", undefined);
    assert.deepEqual(out.senses, [
      {
        pos: "n.",
        zh: "A place where ill people receive medical treatment.",
        en: "A place where ill people receive medical treatment.",
      },
    ]);
    assert.deepEqual(out.ex, [{ en: "She works at the local hospital.", zh: "" }]);
    assert.deepEqual(out.col, ["public hospital"]);
    assert.equal(out.tip, "");
    assert.equal(out.note, "");
    assert.equal(HAN_RE.test(JSON.stringify(out)), false);
  });
});

describe("createLocalizedAtlas", () => {
  it("does not request translation chunks in zh mode", async () => {
    let trCalls = 0;
    const atlas = createLocalizedAtlas({
      index: SAMPLE_INDEX,
      lang: "zh",
      idIndex: null,
      loadRawChunk: async () => SAMPLE_ENTRIES,
      loadTrChunk: async () => {
        trCalls++;
        return SAMPLE_ID_CHUNK;
      },
      img: () => null,
      audio: () => null,
      missingEntryError: (id) => `missing ${id}`,
    });

    const entry = await atlas.entry("library");
    assert.equal(entry.senses[0].zh, "图书馆；藏书室");
    assert.equal(trCalls, 0);
  });

  it("combines translated and untranslated entries in id mode without leaking Chinese", async () => {
    const atlas = createLocalizedAtlas({
      index: SAMPLE_INDEX,
      lang: "id",
      idIndex: SAMPLE_ID_INDEX,
      loadRawChunk: async () => SAMPLE_ENTRIES,
      loadTrChunk: async () => SAMPLE_ID_CHUNK,
      img: () => null,
      audio: () => null,
      missingEntryError: (id) => `missing ${id}`,
    });

    assert.equal(atlas.byId.get("library")?.translated, true);
    assert.equal(atlas.byId.get("hospital")?.translated, false);

    const lib = await atlas.entry("library");
    assert.equal(lib.senses[0].zh, "perpustakaan; ruang baca");
    assert.equal(HAN_RE.test(JSON.stringify(lib)), false);

    const hosp = await atlas.entry("hospital");
    assert.equal(hosp.senses[0].zh, "A place where ill people receive medical treatment.");
    assert.equal(hosp.ex[0].zh, "");
    assert.equal(hosp.col[0], "public hospital");
    assert.equal(hosp.tip, "");
    assert.equal(hosp.note, "");
    assert.equal(HAN_RE.test(JSON.stringify(hosp)), false);
  });

  it("falls back to English when translation chunk load fails and retries on next request", async () => {
    let attempts = 0;
    const atlas = createLocalizedAtlas({
      index: SAMPLE_INDEX,
      lang: "id",
      idIndex: SAMPLE_ID_INDEX,
      loadRawChunk: async () => SAMPLE_ENTRIES,
      loadTrChunk: async () => {
        attempts++;
        if (attempts === 1) throw new Error("network down");
        return SAMPLE_ID_CHUNK;
      },
      img: () => null,
      audio: () => null,
      missingEntryError: (id) => `missing ${id}`,
    });

    const first = await atlas.entry("library");
    assert.equal(attempts, 1);
    assert.equal(first.senses[0].zh, "A place where people read or borrow books.");
    assert.equal(first.ex[0].zh, "");
    assert.equal(first.tip, "");
    assert.equal(HAN_RE.test(JSON.stringify(first)), false);

    // Retry on next request succeeds and returns Indonesian
    const second = await atlas.entry("library");
    assert.equal(attempts, 2);
    assert.equal(second.senses[0].zh, "perpustakaan; ruang baca");
    assert.equal(second.ex[0].zh, "Saya meminjam tiga buku dari perpustakaan.");

    // Subsequent call uses cache without re-fetching translation chunk
    const third = await atlas.entry("library");
    assert.equal(attempts, 2);
    assert.equal(third.senses[0].zh, "perpustakaan; ruang baca");
  });
});
