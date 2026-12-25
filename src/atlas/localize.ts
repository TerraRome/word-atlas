import type { Lang } from "../store/store";
import { splitPair } from "../lib/text";
import type { Atlas, Entry, IndexFile, IndexRow, WordRef } from "./types";

/**
 * Generated per-word index entry in `public/atlas/i18n/id/index.json`:
 * `[firstMeaning, remainingMeanings, translatedFlag]`.
 */
export type IdIndexEntry = [string, string, 0 | 1];
export type IdIndexFile = Record<string, IdIndexEntry>;

/** Runtime translation payload per word in `public/atlas/i18n/id/entries/N.json`. */
export interface EntryTranslation {
  senses: string[];
  ex: string[];
  col: string[];
  tip: string;
  note?: string;
}

export type IdChunkFile = Record<string, EntryTranslation>;

export function indexByWord(words: WordRef[]): Map<string, WordRef> {
  const map = new Map<string, WordRef>();
  for (const w of words) {
    const key = w.word.toLowerCase();
    if (!map.has(key)) map.set(key, w);
  }
  return map;
}

export function localizeWordRefs(rows: IndexRow[], lang: Lang, idIndex: IdIndexFile | null): WordRef[] {
  return rows.map((r, order) => {
    if (lang === "zh") {
      return {
        id: r[0],
        word: r[1],
        zh: r[2],
        more: r[7] || undefined,
        translated: true,
        ipa: r[3],
        cefr: r[4],
        topic: r[5],
        media: r[6],
        order,
      };
    }
    const tr = idIndex?.[r[0]];
    return {
      id: r[0],
      word: r[1],
      zh: tr ? tr[0] : "",
      more: tr && tr[1] ? tr[1] : undefined,
      translated: tr ? tr[2] === 1 : false,
      ipa: r[3],
      cefr: r[4],
      topic: r[5],
      media: r[6],
      order,
    };
  });
}

export function localizeEntry(entry: Entry, lang: Lang, tr: EntryTranslation | null | undefined): Entry {
  if (lang === "zh") return entry;
  if (!tr) {
    return {
      ...entry,
      senses: entry.senses.map((s) => ({ pos: s.pos, zh: s.en, en: s.en })),
      ex: entry.ex.map((x) => ({ en: x.en, zh: "" })),
      col: entry.col.map((c) => splitPair(c).en),
      tip: "",
      note: "",
    };
  }
  return {
    ...entry,
    senses: entry.senses.map((s, i) => ({
      pos: s.pos,
      zh: tr.senses[i] || s.en,
      en: s.en,
    })),
    ex: entry.ex.map((x, i) => ({
      en: x.en,
      zh: tr.ex[i] ?? "",
    })),
    col: entry.col.map((c, i) => {
      const { en } = splitPair(c);
      const meaning = tr.col[i] ?? "";
      return meaning ? `${en}｜${meaning}` : en;
    }),
    tip: tr.tip ?? "",
    note: tr.note || "",
  };
}

export interface LocalizedAtlasOptions {
  index: IndexFile;
  lang: Lang;
  idIndex: IdIndexFile | null;
  loadRawChunk: (chunk: number) => Promise<Entry[]>;
  loadTrChunk?: (chunk: number) => Promise<IdChunkFile>;
  img: Atlas["img"];
  audio: Atlas["audio"];
  missingEntryError: (id: string) => string;
}

export function createLocalizedAtlas(opts: LocalizedAtlasOptions): Atlas {
  const { index: idx, lang, idIndex, loadRawChunk, loadTrChunk, img, audio, missingEntryError } = opts;
  const words = localizeWordRefs(idx.words, lang, idIndex);
  const byId = new Map(words.map((w) => [w.id, w]));
  const byWord = indexByWord(words);

  const rawChunks = new Map<number, Entry[]>();
  const rawPending = new Map<number, Promise<Entry[]>>();
  const trChunks = new Map<number, IdChunkFile>();
  const trPending = new Map<number, Promise<IdChunkFile | null>>();
  const cache = new Map<string, Entry>();

  const ensureRawChunk = (n: number): Promise<Entry[]> => {
    const existing = rawChunks.get(n);
    if (existing) return Promise.resolve(existing);
    let p = rawPending.get(n);
    if (!p) {
      p = loadRawChunk(n)
        .then((list) => {
          rawChunks.set(n, list);
          return list;
        })
        .finally(() => {
          rawPending.delete(n);
        });
      rawPending.set(n, p);
    }
    return p;
  };

  const tryLoadTrChunk = (n: number): Promise<IdChunkFile | null> => {
    if (lang === "zh" || !loadTrChunk) return Promise.resolve(null);
    const existing = trChunks.get(n);
    if (existing) return Promise.resolve(existing);
    let p = trPending.get(n);
    if (!p) {
      p = loadTrChunk(n)
        .then((data) => {
          trChunks.set(n, data);
          return data;
        })
        .catch(() => null)
        .finally(() => {
          trPending.delete(n);
        });
      trPending.set(n, p);
    }
    return p;
  };

  const loadChunk = async (n: number) => {
    const [rawList, trMap] = await Promise.all([ensureRawChunk(n), tryLoadTrChunk(n)]);
    for (const raw of rawList) {
      cache.set(raw.id, localizeEntry(raw, lang, trMap?.[raw.id]));
    }
  };

  return {
    id: idx.id,
    name: idx.name,
    kind: "open",
    count: idx.count,
    examples: idx.examples,
    illustrated: idx.illustrated,
    topics: idx.topics,
    cefr: idx.cefr,
    words,
    byId,
    byWord,
    peek: (id) => cache.get(id),
    async entry(id) {
      const ref = byId.get(id);
      if (!ref) throw new Error(missingEntryError(id));
      const chunk = Math.floor(ref.order / idx.chunk);
      const hit = cache.get(id);
      if (hit && (lang === "zh" || !loadTrChunk || trChunks.has(chunk))) return hit;
      await loadChunk(chunk);
      const e = cache.get(id);
      if (!e) throw new Error(missingEntryError(id));
      return e;
    },
    img,
    audio,
  };
}
