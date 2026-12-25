import assert from "node:assert/strict";
import { test } from "node:test";
import type { Atlas, WordRef } from "../atlas/types";
import { setLang } from "./i18n";
import { damerauLevenshtein, matchedGloss, matchSense, searchAtlas, sensesOf } from "./search";

const ref = (id: string, word: string, zh: string, more?: string, order = 0): WordRef => ({
  id,
  word,
  zh,
  more,
  ipa: "",
  cefr: 1,
  topic: 13,
  media: 0,
  order,
});

const wind = ref("wind", "wind", "n. 风", "v. 缠绕；卷绕|v. 蜿蜒；曲折延伸", 0);
const breeze = ref("breeze", "breeze", "n. 微风", undefined, 1);
const wander = ref("wander", "wander", "v. 蜿蜒；漫步", undefined, 2);
const atlas = { words: [wind, breeze, wander] } as unknown as Atlas;
const ids = (q: string) => searchAtlas(atlas, q).map((w) => w.id);

test("a later sense is still searchable", () => {
  assert.deepEqual(ids("缠绕"), ["wind"]);
  assert.ok(ids("蜿蜒").includes("wind"));
});

test("the matched sense is the one reported back", () => {
  assert.equal(matchSense(wind, "缠绕")?.sense, "v. 缠绕；卷绕");
  assert.equal(matchSense(wind, "蜿蜒")?.sense, "v. 蜿蜒；曲折延伸");
  assert.equal(matchSense(breeze, "缠绕"), null);
});

test("an exact meaning outranks a mention inside a longer gloss", () => {
  assert.equal(ids("风")[0], "wind");
});

test("the first sense still wins a tie", () => {
  // 蜿蜒 is sense 0 of `wander` but sense 2 of `wind`.
  assert.equal(ids("蜿蜒")[0], "wander");
});

test("single-sense rows are unaffected", () => {
  assert.deepEqual(sensesOf(breeze), ["n. 微风"]);
  assert.deepEqual(sensesOf(wind), ["n. 风", "v. 缠绕；卷绕", "v. 蜿蜒；曲折延伸"]);
});

test("English search keeps exact > prefix > infix", () => {
  assert.equal(ids("wind")[0], "wind");
  assert.deepEqual(ids("win"), ["wind"]);
  assert.ok(ids("and").includes("wander"));
  assert.deepEqual(ids(""), []);
});

test("damerauLevenshtein treats adjacent transposition as one edit and enforces maxDist", () => {
  assert.equal(damerauLevenshtein("recieve", "receive", 2), 1);
  assert.equal(damerauLevenshtein("enviroment", "environment", 2), 1);
  assert.equal(damerauLevenshtein("accomodate", "accommodate", 2), 1);
  assert.equal(damerauLevenshtein("acomodate", "accommodate", 2), 2);
  assert.ok(damerauLevenshtein("xyz", "wind", 1) > 1);
});

test("fuzzy fallback recovers common typos including omissions and transpositions", () => {
  const environment = ref("environment", "environment", "n. 环境", undefined, 0);
  const accommodate = ref("accommodate", "accommodate", "v. 容纳；适应", undefined, 1);
  const receive = ref("receive", "receive", "v. 收到", undefined, 2);
  const recipe = ref("recipe", "recipe", "n. 食谱", undefined, 3);
  const typoAtlas = {
    words: [environment, accommodate, receive, recipe, wind],
  } as unknown as Atlas;

  assert.equal(searchAtlas(typoAtlas, "enviroment")[0]?.id, "environment");
  assert.equal(searchAtlas(typoAtlas, "accomodate")[0]?.id, "accommodate");
  assert.equal(searchAtlas(typoAtlas, "recieve")[0]?.id, "receive");
  // Two edits allowed for queries of length >= 6
  assert.equal(searchAtlas(typoAtlas, "acomodate")[0]?.id, "accommodate");
  // Short queries (3-5 chars): distance 1 matches, distance 2 does not
  assert.equal(searchAtlas(typoAtlas, "wnid")[0]?.id, "wind");
  assert.deepEqual(searchAtlas(typoAtlas, "wxyd"), []);
  // Very short queries (< 3 chars) skip fuzzy fallback
  assert.deepEqual(searchAtlas(typoAtlas, "wn"), []);
});

test("exact, prefix, and substring hits always outrank fuzzy matches without duplicates", () => {
  const form = ref("form", "form", "n. 形式", undefined, 0);
  const format = ref("format", "format", "n. 格式", undefined, 1);
  const inform = ref("inform", "inform", "v. 通知", undefined, 2);
  const from = ref("from", "from", "prep. 从", undefined, 3);
  const firm = ref("firm", "firm", "n. 公司", undefined, 4);
  const rankAtlas = { words: [firm, from, inform, format, form] } as unknown as Atlas;

  const res = searchAtlas(rankAtlas, "form").map((w) => w.id);
  assert.deepEqual(res.slice(0, 3), ["form", "format", "inform"]);
  assert.ok(res.includes("from"));
  assert.ok(res.includes("firm"));
  assert.equal(new Set(res).size, res.length);
});

const idRef = (
  id: string,
  word: string,
  zh: string,
  more?: string,
  order = 0,
  translated = true,
): WordRef => ({
  id,
  word,
  zh,
  more,
  translated,
  ipa: "",
  cefr: 1,
  topic: 0,
  media: 0,
  order,
});

test("Indonesian meaning search finds library, rumah sakit, handles case and extra spaces", () => {
  const library = idRef("library", "library", "n. perpustakaan", "n. koleksi; pustaka (kumpulan buku atau berkas digital)", 0);
  const hospital = idRef("hospital", "hospital", "n. rumah sakit", undefined, 1);
  const idAtlas = { words: [library, hospital] } as unknown as Atlas;

  assert.equal(searchAtlas(idAtlas, "perpustakaan")[0]?.id, "library");
  assert.equal(searchAtlas(idAtlas, "PERPUSTAKAAN")[0]?.id, "library");
  assert.equal(searchAtlas(idAtlas, "rumah sakit")[0]?.id, "hospital");
  assert.equal(searchAtlas(idAtlas, "  Rumah   Sakit  ")[0]?.id, "hospital");
});

test("Latin search ranks headword exact > meaning exact > headword prefix > meaning whole-word > partial > typo", () => {
  const air = idRef("air", "air", "n. udara", undefined, 0);
  const water = idRef("water", "water", "n. air", undefined, 1);
  const airport = idRef("airport", "airport", "n. bandara", undefined, 2);
  const beverage = idRef("beverage", "beverage", "n. air minum", undefined, 3);
  const chair = idRef("chair", "chair", "n. kursi", undefined, 4);
  const airdrome = idRef("hangar", "hangar", "n. airlangga", undefined, 5);
  const liquid = idRef("liquid", "liquid", "n. cairan", undefined, 6);
  const rankAtlas = {
    words: [liquid, airdrome, chair, beverage, airport, water, air],
  } as unknown as Atlas;

  const res = searchAtlas(rankAtlas, "air").map((w) => w.id);
  assert.deepEqual(res.slice(0, 4), ["air", "water", "airport", "beverage"]);
  // Partial matches come after whole-word meaning matches: infix headword & meaning word-prefix.
  assert.ok(res.indexOf("chair") >= 4);
  assert.ok(res.indexOf("hangar") >= 4);
  // Substring inside a meaning word ("cairan") must not match.
  assert.equal(res.includes("liquid"), false);
});

test("meaning exact ignores POS labels and text in parentheses, and prefers earlier senses then shorter text", () => {
  const library = idRef(
    "library",
    "library",
    "n. perpustakaan",
    "n. koleksi; pustaka (kumpulan buku atau berkas digital)",
    0,
  );
  const archive = idRef("archive", "archive", "n. pustaka", undefined, 1);
  const longGloss = idRef("bookroom", "bookroom", "n. pustaka; ruang baca yang sangat luas", undefined, 2);
  const idAtlas = { words: [library, longGloss, archive] } as unknown as Atlas;

  // All three are meaning exact for "pustaka": sense 0 shorter (archive) > sense 0 longer (bookroom) > sense 1 (library).
  assert.deepEqual(
    searchAtlas(idAtlas, "pustaka").map((w) => w.id),
    ["archive", "bookroom", "library"],
  );
});

test("untranslated definitions are not matched by meaning, but headwords remain searchable", () => {
  const air = idRef("air", "air", "n. udara", undefined, 0, true);
  const water = idRef("water", "water", "n. air", undefined, 1, true);
  const balloon = idRef("balloon", "balloon", "n. a bag filled with hot air", undefined, 2, false);
  const idAtlas = { words: [air, water, balloon] } as unknown as Atlas;

  assert.deepEqual(
    searchAtlas(idAtlas, "air").map((w) => w.id),
    ["air", "water"],
  );
  assert.deepEqual(
    searchAtlas(idAtlas, "balloon").map((w) => w.id),
    ["balloon"],
  );
});

test("part-of-speech labels never match Latin queries", () => {
  const library = idRef("library", "library", "n. perpustakaan", "v. menyimpan", 0);
  const soft = idRef("soft", "soft", "adj. lembut", undefined, 1);
  const idAtlas = { words: [library, soft] } as unknown as Atlas;

  assert.deepEqual(searchAtlas(idAtlas, "n"), []);
  assert.deepEqual(searchAtlas(idAtlas, "v"), []);
  assert.deepEqual(searchAtlas(idAtlas, "adj"), []);
});

test("zh mode searches headwords only for Latin queries", () => {
  const water = idRef("water", "water", "n. air", undefined, 0, true);
  const ielts = idRef("test", "test", "n. IELTS 考试", undefined, 1, true);
  const zhAtlas = { words: [water, ielts] } as unknown as Atlas;

  setLang("zh");
  try {
    assert.deepEqual(searchAtlas(zhAtlas, "air"), []);
    assert.deepEqual(searchAtlas(zhAtlas, "ielts"), []);
    assert.deepEqual(
      searchAtlas(zhAtlas, "water").map((w) => w.id),
      ["water"],
    );
    assert.deepEqual(
      searchAtlas(zhAtlas, "考试").map((w) => w.id),
      ["test"],
    );
  } finally {
    setLang("id");
  }
});

test("matchedGloss returns the matched sense for meaning hits and the first sense for headword hits", () => {
  const library = idRef(
    "library",
    "library",
    "n. perpustakaan",
    "n. koleksi; pustaka (kumpulan buku atau berkas digital)",
    0,
  );
  const air = idRef("air", "air", "n. udara", "v. mengudarakan", 1);

  assert.equal(matchedGloss(library, "pustaka"), "n. koleksi; pustaka (kumpulan buku atau berkas digital)");
  assert.equal(matchedGloss(library, "lib"), "n. perpustakaan");
  assert.equal(matchedGloss(library, ""), "n. perpustakaan");
  assert.equal(matchedGloss(air, "air"), "n. udara");
  assert.equal(matchedGloss(wind, "缠绕"), "v. 缠绕；卷绕");
});
