import { getLang, t } from "../lib/i18n";
import { localizeTopics } from "../lib/i18n/topics";
import { createLocalizedAtlas, indexByWord, type IdChunkFile, type IdIndexFile } from "./localize";
import type { Atlas, Entry, IndexFile, WordRef } from "./types";
import { MEDIA } from "./types";

const BASE = (import.meta.env?.BASE_URL ?? "/").replace(/\/$/, "");
const ATLAS_BASE = (import.meta.env?.VITE_ATLAS_BASE_URL || `${BASE}/atlas`).replace(/\/$/, "");
const url = (p: string) => `${ATLAS_BASE}/${p}`;

async function fetchIdIndex(): Promise<IdIndexFile | null> {
  const once = () =>
    fetch(url("i18n/id/index.json"))
      .then((r) => (r.ok ? (r.json() as Promise<IdIndexFile>) : null))
      .catch(() => null);
  return (await once()) ?? (await once());
}

export async function loadOpenAtlas(): Promise<Atlas> {
  const lang = getLang();
  const [res, idIndex] = await Promise.all([
    fetch(url("index.json")),
    lang === "id" ? fetchIdIndex() : Promise.resolve(null),
  ]);
  if (!res.ok) throw new Error(t("词库索引加载失败（{status}）", { status: res.status }));
  const idx = (await res.json()) as IndexFile;

  return createLocalizedAtlas({
    index: { ...idx, topics: localizeTopics(idx.topics) },
    lang,
    idIndex,
    loadRawChunk: (n) =>
      fetch(url(`entries/${n}.json`)).then((r) => {
        if (!r.ok) throw new Error(t("词条加载失败（{status}）", { status: r.status }));
        return r.json() as Promise<Entry[]>;
      }),
    loadTrChunk:
      lang === "id"
        ? (n) =>
            fetch(url(`i18n/id/entries/${n}.json`)).then((r) => {
              if (!r.ok) throw new Error(`i18n chunk ${n} failed (${r.status})`);
              return r.json() as Promise<IdChunkFile>;
            })
        : undefined,
    img: (ref, size = "full") =>
      ("media" in ref && typeof ref.media === "number" ? ref.media : (ref as Entry).m) & MEDIA.img
        ? url(`${size === "thumb" ? "thumb" : "img"}/${ref.id}.webp`)
        : null,
    audio(ref, kind) {
      const m = "media" in ref && typeof ref.media === "number" ? ref.media : (ref as Entry).m;
      const bit = MEDIA[kind];
      return m & bit ? url(`audio/${kind}/${ref.id}.mp3`) : null;
    },
    missingEntryError: (id) => t("没有找到词条 {id}", { id }),
  });
}

/** Rows from the legacy private catalog served only by the local dev server. */
interface PrivateWord {
  id: string;
  seq: number;
  word: string;
  meaning: string;
  phonetic: string;
  sentence: string;
  translation: string;
  hint: string;
  image?: string | null;
  uk?: string | null;
  us?: string | null;
  sentenceAudio?: string | null;
}

export async function loadPrivateAtlas(open: Atlas | null): Promise<Atlas | null> {
  let res: Response;
  try {
    res = await fetch("/local/catalog.json", { cache: "no-store" });
  } catch {
    return null;
  }
  if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return null;
  const cat = (await res.json()) as { id: string; name: string; words: PrivateWord[] };
  const entries = new Map<string, Entry>();
  const twins = new Map(open?.words.map((o) => [o.word.toLowerCase(), o]) ?? []);
  const words: WordRef[] = cat.words.map((w, order) => {
    const twin = twins.get(w.word.toLowerCase());
    const pos = (w.meaning.match(/·\s*([a-z]+\.)\s*$/) || [])[1] || "";
    const zh = w.meaning.replace(/\s*·\s*[a-z]+\.\s*$/, "");
    entries.set(w.id, {
      id: w.id,
      w: w.word,
      uk: w.phonetic,
      us: "",
      senses: [{ pos, zh, en: "" }],
      ex: w.sentence ? [{ en: w.sentence, zh: w.translation }] : [],
      col: [],
      fam: [],
      syn: [],
      ant: [],
      tip: w.hint,
      cefr: twin ? (open?.cefr[twin.cefr] ?? "B1") : "B1",
      topic: twin ? (open?.topics[twin.topic]?.[0] ?? "thinking") : "thinking",
      m: (w.image ? MEDIA.img : 0) | (w.uk ? MEDIA.uk : 0) | (w.us ? MEDIA.us : 0) | (w.sentenceAudio ? MEDIA.ex : 0),
      media: { img: w.image, uk: w.uk, us: w.us, ex: w.sentenceAudio },
    });
    const sense = entries.get(w.id)!.senses;
    return {
      id: w.id,
      word: w.word,
      zh: `${pos} ${zh}`.trim(),
      more: sense
        .slice(1)
        .map((s) => `${s.pos} ${s.zh}`.trim())
        .join("|") || undefined,
      ipa: w.phonetic,
      cefr: twin?.cefr ?? 2,
      topic: twin?.topic ?? 16,
      media: entries.get(w.id)!.m,
      order,
    };
  });
  const byId = new Map(words.map((w) => [w.id, w]));
  const byWord = indexByWord(words);
  const pick = (ref: WordRef | Entry) => entries.get(ref.id)?.media;
  return {
    id: cat.id,
    name: cat.name,
    kind: "private",
    count: words.length,
    examples: [...entries.values()].reduce((n, e) => n + e.ex.length, 0),
    illustrated: words.filter((w) => w.media & MEDIA.img).length,
    topics: open?.topics ?? [["thinking", t("综合")]],
    cefr: open?.cefr ?? ["A1", "A2", "B1", "B2", "C1", "C2"],
    words,
    byId,
    byWord,
    peek: (id) => entries.get(id),
    entry: async (id) => {
      const e = entries.get(id);
      if (!e) throw new Error(t("没有找到词条 {id}", { id }));
      return e;
    },
    img: (ref) => pick(ref)?.img ?? null,
    audio: (ref, kind) => pick(ref)?.[kind] ?? null,
  };
}
