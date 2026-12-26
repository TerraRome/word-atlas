import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadEntry } from "./context";
import { createLocalizedAtlas, type IdChunkFile, type IdIndexFile } from "./localize";
import type { Atlas, Entry, IndexFile } from "./types";

const SAMPLE_INDEX: IndexFile = {
  id: "word-atlas-open",
  name: "Word Atlas",
  count: 1,
  examples: 1,
  illustrated: 0,
  chunk: 100,
  topics: [["education", "教育"]],
  cefr: ["A1"],
  words: [["library", "library", "n. 图书馆", "/ˈlaɪbrəri/", 0, 0, 0, ""]],
};

const SAMPLE_ENTRY: Entry = {
  id: "library",
  w: "library",
  uk: "/ˈlaɪbrəri/",
  us: "/ˈlaɪbreri/",
  senses: [{ pos: "n.", zh: "图书馆", en: "A place where people read or borrow books." }],
  ex: [{ en: "I borrowed a book from the library.", zh: "我从图书馆借了一本书。" }],
  col: [],
  fam: [],
  syn: [],
  ant: [],
  tip: "",
  cefr: "A1",
  topic: "education",
  m: 0,
};

const SAMPLE_ID_INDEX: IdIndexFile = {
  library: ["n. perpustakaan", "", 1],
};

const SAMPLE_ID_CHUNK: IdChunkFile = {
  library: {
    senses: ["perpustakaan"],
    ex: ["Saya meminjam buku dari perpustakaan."],
    col: [],
    tip: "",
  },
};

const flushMicrotasks = () => new Promise<void>((r) => setTimeout(r, 0));

describe("loadEntry", () => {
  it("shows cached English fallback immediately, retries atlas.entry, and updates to Indonesian when translation loads", async () => {
    let trAttempts = 0;
    const atlas = createLocalizedAtlas({
      index: SAMPLE_INDEX,
      lang: "id",
      idIndex: SAMPLE_ID_INDEX,
      loadRawChunk: async () => [SAMPLE_ENTRY],
      loadTrChunk: async () => {
        trAttempts++;
        if (trAttempts === 1) throw new Error("network down");
        return SAMPLE_ID_CHUNK;
      },
      img: () => null,
      audio: () => null,
      missingEntryError: (id) => `missing ${id}`,
    });

    // First load populates cache with English fallback because translation chunk failed
    const fallback = await atlas.entry("library");
    assert.equal(fallback.senses[0].zh, "A place where people read or borrow books.");
    assert.equal(atlas.peek("library"), fallback);

    const seenEntries: Array<Entry | undefined> = [];
    const seenErrors: Array<string | null> = [];
    loadEntry(
      atlas,
      "library",
      (e) => seenEntries.push(e),
      (err) => seenErrors.push(err),
    );

    // Shows cached fallback synchronously
    assert.equal(seenEntries[0]?.senses[0].zh, "A place where people read or borrow books.");
    assert.deepEqual(seenErrors, [null]);

    await flushMicrotasks();

    assert.equal(trAttempts, 2, "must retry loading the translation chunk even when peek had a fallback hit");
    assert.equal(seenEntries[seenEntries.length - 1]?.senses[0].zh, "perpustakaan");
    assert.deepEqual(seenErrors, [null]);
  });

  it("does not report an error when atlas.entry fails but peek already returned a hit", async () => {
    const atlas: Pick<Atlas, "peek" | "entry"> = {
      peek: () => SAMPLE_ENTRY,
      entry: async () => {
        throw new Error("offline");
      },
    };
    const seenEntries: Array<Entry | undefined> = [];
    const seenErrors: Array<string | null> = [];
    loadEntry(
      atlas,
      "library",
      (e) => seenEntries.push(e),
      (err) => seenErrors.push(err),
    );

    await flushMicrotasks();

    assert.deepEqual(seenEntries, [SAMPLE_ENTRY]);
    assert.deepEqual(seenErrors, [null]);
  });

  it("reports error when peek misses and atlas.entry fails", async () => {
    const atlas: Pick<Atlas, "peek" | "entry"> = {
      peek: () => undefined,
      entry: async () => {
        throw new Error("load failed");
      },
    };
    const seenEntries: Array<Entry | undefined> = [];
    const seenErrors: Array<string | null> = [];
    loadEntry(
      atlas,
      "library",
      (e) => seenEntries.push(e),
      (err) => seenErrors.push(err),
    );

    await flushMicrotasks();

    assert.deepEqual(seenEntries, [undefined]);
    assert.deepEqual(seenErrors, [null, "load failed"]);
  });

  it("ignores late resolution after cleanup cancels the load", async () => {
    let resolveEntry!: (e: Entry) => void;
    const atlas: Pick<Atlas, "peek" | "entry"> = {
      peek: () => undefined,
      entry: () =>
        new Promise<Entry>((r) => {
          resolveEntry = r;
        }),
    };
    const seenEntries: Array<Entry | undefined> = [];
    const cancel = loadEntry(
      atlas,
      "library",
      (e) => seenEntries.push(e),
      () => {},
    );
    cancel();
    resolveEntry(SAMPLE_ENTRY);

    await flushMicrotasks();

    assert.deepEqual(seenEntries, [undefined]);
  });
});
