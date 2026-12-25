/**
 * Search the atlas by English spelling, Chinese gloss, or Indonesian meaning.
 *
 * The index row only has room for the headword's first meaning, so a Chinese
 * query for 缠绕 used to miss `wind` (n. 风 / v. 缠绕 / v. 蜿蜒). Every row now
 * carries its remaining senses in `WordRef.more`; the matcher below looks at
 * all of them and prefers the earliest, tightest gloss that fits.
 */
import type { Atlas, WordRef } from "../atlas/types";
import { getLang } from "./i18n";

const HAN = /[\u4e00-\u9fff]/;

/** True when the query should be matched against Chinese glosses. */
export const isChinese = (q: string) => HAN.test(q);

/** Known part-of-speech prefixes stripped before matching glosses. */
const POS_PREFIX =
  /^(?:n|v|vt|vi|adj|adv|prep|conj|pron|det|int|interj|num|phr|aux|modal|art|abbr|excl)\.(?:\s+|$)/i;

const PARENS = /\([^)]*\)|（[^）]*）/g;

const normalizeSpaces = (s: string) => s.trim().replace(/\s+/g, " ");
const normalizeQuery = (raw: string) => normalizeSpaces(raw).toLowerCase();

/** Every gloss on a row — first sense (what the grid shows) included. */
export function sensesOf(w: WordRef): string[] {
  const list = w.more ? [w.zh, ...w.more.split("|")] : [w.zh];
  return list.filter(Boolean);
}

/** `n. 风` → `风`, so an exact meaning still counts as exact. */
const bare = (sense: string) => sense.replace(POS_PREFIX, "");

const isWordChar = (code: number) =>
  (code >= 97 && code <= 122) ||
  (code >= 48 && code <= 57) ||
  (code >= 0x00c0 && code <= 0x024f);

interface PreparedSense {
  raw: string;
  text: string;
  equivalents: string[];
}

interface PreparedRow {
  ref: WordRef;
  wordLower: string;
  senses: PreparedSense[] | null;
}

const preparedAtlasCache = new WeakMap<Atlas, PreparedRow[]>();

function prepareSenses(w: WordRef): PreparedSense[] | null {
  if (w.translated === false) return null;
  const list = sensesOf(w);
  const out: PreparedSense[] = [];
  for (const raw of list) {
    const text = normalizeSpaces(bare(raw).toLowerCase());
    if (!text) continue;
    const equivalents = text
      .replace(PARENS, "")
      .split(/[;；]/)
      .map(normalizeSpaces)
      .filter(Boolean);
    out.push({ raw, text, equivalents });
  }
  return out;
}

function getPrepared(atlas: Atlas): PreparedRow[] {
  let rows = preparedAtlasCache.get(atlas);
  if (!rows) {
    rows = atlas.words.map((ref) => ({
      ref,
      wordLower: ref.word.toLowerCase(),
      senses: prepareSenses(ref),
    }));
    preparedAtlasCache.set(atlas, rows);
  }
  return rows;
}

function matchHeadword(wordLower: string, q: string): number {
  if (wordLower === q) return 6000;
  if (wordLower.startsWith(q)) return 4000 - Math.min(200, wordLower.length);
  const at = wordLower.indexOf(q);
  if (at >= 0) return 2000 - Math.min(100, at) - Math.min(100, wordLower.length);
  return 0;
}

function matchPreparedSenses(senses: PreparedSense[], q: string): { sense: string; score: number } | null {
  let best: { sense: string; score: number } | null = null;
  for (let i = 0; i < senses.length; i++) {
    const s = senses[i];
    const penalty = Math.min(200, i * 30) + Math.min(100, s.text.length * 0.5);
    let score = 0;
    if (s.equivalents.includes(q)) {
      score = 5000 - penalty;
    } else {
      let isWholeWord = false;
      let isWordStart = false;
      let pos = 0;
      const limit = s.text.length - q.length;
      while (pos <= limit) {
        const at = s.text.indexOf(q, pos);
        if (at < 0) break;
        const leftOk = at === 0 || !isWordChar(s.text.charCodeAt(at - 1));
        if (leftOk) {
          isWordStart = true;
          const end = at + q.length;
          const rightOk = end === s.text.length || !isWordChar(s.text.charCodeAt(end));
          if (rightOk) {
            isWholeWord = true;
            break;
          }
        }
        pos = at + 1;
      }
      if (isWholeWord) score = 3000 - penalty;
      else if (isWordStart) score = 2000 - penalty;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { sense: s.raw, score };
    }
  }
  return best;
}

/**
 * The best gloss on a row for a Chinese or Indonesian query, with its score.
 *
 * Scoring favours, in order: an exact gloss, a gloss that starts with the
 * query, an early match inside a gloss; then earlier senses and shorter
 * glosses, so `风` puts `wind` above a word that merely mentions 风 in a long
 * third sense.
 */
export function matchSense(w: WordRef, raw: string): { sense: string; score: number } | null {
  const q = normalizeQuery(raw);
  if (!q) return null;
  if (isChinese(q)) {
    let best: { sense: string; score: number } | null = null;
    sensesOf(w).forEach((sense, i) => {
      const zh = bare(sense);
      const at = zh.indexOf(q);
      if (at < 0) return;
      let score = zh === q ? 900 : at === 0 ? 700 : 450 - Math.min(100, at);
      score -= i * 30;
      score -= Math.min(60, zh.length * 0.8);
      if (!best || score > best.score) best = { sense, score };
    });
    return best;
  }
  if (getLang() === "zh") return null;
  const senses = prepareSenses(w);
  return senses ? matchPreparedSenses(senses, q) : null;
}

/** The gloss to display next to a search result: matched sense if meaning matched, else first sense. */
export function matchedGloss(w: WordRef, raw: string): string {
  const q = normalizeQuery(raw);
  if (!q) return w.zh;
  if (isChinese(q)) return matchSense(w, q)?.sense ?? w.zh;
  if (getLang() === "zh") return w.zh;
  const hwScore = matchHeadword(w.word.toLowerCase(), q);
  const meaning = matchSense(w, q);
  if (meaning && meaning.score > hwScore) return meaning.sense;
  return w.zh;
}

let row0 = new Uint16Array(64);
let row1 = new Uint16Array(64);
let row2 = new Uint16Array(64);

/**
 * Bounded Damerau-Levenshtein (optimal string alignment) distance.
 * Adjacent transpositions count as a single edit (e.g. `recieve` ↔ `receive` = 1).
 * Returns `maxDist + 1` as soon as distance is guaranteed to exceed `maxDist`.
 */
export function damerauLevenshtein(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (m === 0) return n;
  if (n === 0) return m;

  const need = n + 1;
  if (row0.length < need) {
    const cap = need + 16;
    row0 = new Uint16Array(cap);
    row1 = new Uint16Array(cap);
    row2 = new Uint16Array(cap);
  }

  let prev2 = row0;
  let prev1 = row1;
  let curr = row2;
  const inf = maxDist + 1;

  for (let j = 0; j <= n; j++) prev1[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ai = a.charCodeAt(i - 1);
    const jStart = Math.max(1, i - maxDist);
    const jEnd = Math.min(n, i + maxDist);
    if (jStart > 1) curr[jStart - 1] = inf;

    let rowMin = inf;
    for (let j = jStart; j <= jEnd; j++) {
      const bj = b.charCodeAt(j - 1);
      const cost = ai === bj ? 0 : 1;
      let d = prev1[j] + 1;
      const ins = curr[j - 1] + 1;
      if (ins < d) d = ins;
      const sub = prev1[j - 1] + cost;
      if (sub < d) d = sub;
      if (
        i > 1 &&
        j > 1 &&
        ai === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === bj
      ) {
        const trans = prev2[j - 2] + 1;
        if (trans < d) d = trans;
      }
      curr[j] = d;
      if (d < rowMin) rowMin = d;
    }

    if (jEnd < n) curr[jEnd + 1] = inf;
    if (rowMin > maxDist) return inf;

    const tmp = prev2;
    prev2 = prev1;
    prev1 = curr;
    curr = tmp;
  }

  return prev1[n] <= maxDist ? prev1[n] : maxDist + 1;
}

export function searchAtlas(atlas: Atlas, raw: string, limit = 40): WordRef[] {
  const q = normalizeQuery(raw);
  if (!q) return [];
  const zh = isChinese(q);
  const hits: [number, WordRef][] = [];

  if (zh) {
    for (const w of atlas.words) {
      const score = matchSense(w, q)?.score ?? 0;
      if (score > 0) hits.push([score, w]);
    }
  } else {
    const searchMeanings = getLang() !== "zh";
    const rows = getPrepared(atlas);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      let score = matchHeadword(row.wordLower, q);
      if (searchMeanings && row.senses) {
        const mScore = matchPreparedSenses(row.senses, q)?.score ?? 0;
        if (mScore > score) score = mScore;
      }
      if (score > 0) hits.push([score, row.ref]);
    }
    if (q.length >= 3 && hits.length < 5) {
      const maxDist = q.length <= 5 ? 1 : 2;
      const seen = hits.length > 0 ? new Set(hits.map((h) => h[1].id)) : null;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const lenDiff = Math.abs(row.wordLower.length - q.length);
        if (lenDiff > maxDist || seen?.has(row.ref.id)) continue;
        const dist = damerauLevenshtein(q, row.wordLower, maxDist);
        if (dist <= maxDist) {
          const score = 120 - dist * 40 - lenDiff;
          if (score > 0) hits.push([score, row.ref]);
        }
      }
    }
  }

  hits.sort((a, b) => b[0] - a[0] || a[1].order - b[1].order);
  return hits.slice(0, limit).map((h) => h[1]);
}
