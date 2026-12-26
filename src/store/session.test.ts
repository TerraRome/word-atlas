import assert from "node:assert/strict";
import { test } from "node:test";
import type { Atlas, WordRef } from "../atlas/types";
import { answer, applySpellSetting, buildSession, distractors, dueIds, nextNew, sanitizeSession, todayPlan } from "./session";
import { Rating, type CardState, type Grade } from "./srs";
import { defaultSettings, emptyProgress, REVLOG_MAX, store, type ActiveSession, type Progress, type Step } from "./store";

let n = 0;
const w = (word: string, zh: string, media = 0, extra?: Partial<Pick<WordRef, "more" | "translated" | "cefr">>): WordRef => ({
  id: `w${++n}`,
  word,
  zh,
  ipa: "",
  cefr: extra?.cefr ?? 2,
  topic: 0,
  media,
  order: n,
  ...(extra?.more !== undefined ? { more: extra.more } : {}),
  ...(extra?.translated !== undefined ? { translated: extra.translated } : {}),
});

const atlasOf = (words: WordRef[]) =>
  ({
    words,
    byId: new Map(words.map((x) => [x.id, x])),
  }) as unknown as Atlas;

const dueCard = (due: number): CardState => ({
  due,
  s: 5,
  d: 5,
  el: 1,
  sd: 1,
  ls: 0,
  reps: 2,
  lapses: 0,
  st: 2,
  last: due - 1000,
  seen: due - 2000,
});

test("never offers a distractor that shares any meaning with the answer", () => {
  const spring = w("spring", "n. 春天；弹簧 | n. 泉水");
  const fountain = w("fountain", "n. 泉水"); // 泉水 is a *secondary* sense of spring
  const clean1 = w("summer", "n. 夏天");
  const clean2 = w("winter", "n. 冬天");
  const atlas = atlasOf([spring, fountain, clean1, clean2]);
  const options = distractors(atlas, spring, "meaning", 1);
  assert.ok(options.includes(spring.id), "the correct answer is always present");
  assert.ok(!options.includes(fountain.id), "a word meaning 泉水 must not be a distractor for spring");
});

test("never offers two distractors that share a meaning", () => {
  const spring = w("spring", "n. 春天");
  const car = w("car", "n. 小汽车；轿车");
  const automobile = w("automobile", "n. 轿车"); // shares 轿车 with car, different full gloss
  const book = w("book", "n. 书本");
  const atlas = atlasOf([spring, car, automobile, book]);
  const options = distractors(atlas, spring, "meaning", 1);
  assert.ok(!(options.includes(car.id) && options.includes(automobile.id)), "car and automobile share 轿车; only one may appear");
});

test("buildSession with newOnly skips due reviews and schedules only fresh words", () => {
  const reviewed = w("apple", "n. 苹果");
  const fresh1 = w("banana", "n. 香蕉");
  const fresh2 = w("cherry", "n. 樱桃");
  const fresh3 = w("grape", "n. 葡萄");
  const atlas = atlasOf([reviewed, fresh1, fresh2, fresh3]);
  const p: Progress = {
    ...emptyProgress("test"),
    cards: { [reviewed.id]: dueCard(Date.now() - 60_000) },
  };
  const s = { ...defaultSettings, dailyNew: 2 };

  const normal = buildSession(atlas, p, s);
  assert.deepEqual(normal.reviewIds, [reviewed.id]);
  assert.deepEqual(normal.newIds, [fresh1.id, fresh2.id]);

  const newOnly = buildSession(atlas, p, s, { newOnly: true });
  assert.deepEqual(newOnly.reviewIds, []);
  assert.deepEqual(newOnly.newIds, [fresh1.id, fresh2.id]);
  assert.ok(newOnly.steps.every((step) => step.id !== reviewed.id));
});

test("todayPlan respects explicit now timestamp for newly due cards", () => {
  const word = w("orbit", "n. 轨道");
  const atlas = atlasOf([word]);
  const t0 = 1_700_000_000_000;
  const p: Progress = {
    ...emptyProgress("test"),
    cards: { [word.id]: dueCard(t0 + 30_000) },
  };
  assert.deepEqual(todayPlan(atlas, p, defaultSettings, t0).due, []);
  assert.deepEqual(todayPlan(atlas, p, defaultSettings, t0 + 60_000).due, [word.id]);
});

test("applySpellSetting rewrites remaining spell steps, preserves retry, and keeps non-spell steps", () => {
  const a = w("amber", "n. 琥珀", 1);
  const b = w("beacon", "n. 灯塔");
  const c = w("cedar", "n. 雪松");
  const d = w("delta", "n. 三角洲");
  const atlas = atlasOf([a, b, c, d]);
  const sess: ActiveSession = {
    id: "s1",
    started: 1000,
    index: 1,
    graded: {},
    newIds: [],
    reviewIds: [a.id, b.id, c.id],
    steps: [
      { id: a.id, kind: "spell" }, // already completed (i < index): untouched
      { id: b.id, kind: "spell" }, // active un-answered: rewritten
      { id: c.id, kind: "spell", retry: true }, // future retry: rewritten with retry preserved
      { id: d.id, kind: "meaning", options: [d.id, a.id, b.id, c.id] },
    ],
  };
  const p: Progress = { ...emptyProgress("test"), session: sess };
  const next = applySpellSetting(atlas, p, { ...defaultSettings, spell: false });
  assert.ok(next.session);
  assert.equal(next.session.steps[0].kind, "spell", "past step before index stays untouched");
  assert.notEqual(next.session.steps[1].kind, "spell");
  assert.notEqual(next.session.steps[1].kind, "intro");
  if (next.session.steps[1].kind !== "intro") {
    assert.ok(next.session.steps[1].options?.includes(b.id));
    assert.equal(next.session.steps[1].retry, undefined);
  }
  assert.notEqual(next.session.steps[2].kind, "spell");
  if (next.session.steps[2].kind !== "intro") {
    assert.equal(next.session.steps[2].retry, true, "retry flag must be preserved");
    assert.ok(next.session.steps[2].options?.includes(c.id));
  }
  assert.deepEqual(next.session.steps[3], sess.steps[3]);
});

test("applySpellSetting skips active pending spell step and handles missing word IDs gracefully", () => {
  const a = w("echo", "n. 回声");
  const b = w("fjord", "n. 峡湾");
  const c = w("glacier", "n. 冰川");
  const atlas = atlasOf([a, b, c]);
  const sess: ActiveSession = {
    id: "s2",
    started: 2000,
    index: 0,
    graded: {},
    newIds: [],
    reviewIds: [a.id, "missing-id", b.id],
    pending: { correct: false, value: "eko" },
    steps: [
      { id: a.id, kind: "spell" }, // active & pending -> must stay spell
      { id: "missing-id", kind: "spell" }, // missing from atlas -> must not throw
      { id: b.id, kind: "spell", retry: true }, // future valid -> rewritten
    ],
  };
  const p: Progress = { ...emptyProgress("test"), session: sess };
  const next = applySpellSetting(atlas, p, { ...defaultSettings, spell: false });
  assert.ok(next.session);
  assert.equal(next.session.steps[0].kind, "spell", "active pending step must not be rewritten");
  assert.equal(next.session.steps[1].id, "missing-id", "missing word step is skipped gracefully");
  assert.notEqual(next.session.steps[2].kind, "spell", "future spell step after pending is rewritten");
  if (next.session.steps[2].kind !== "intro") {
    assert.equal(next.session.steps[2].retry, true);
  }

  // No-op when spell is true or session is finished
  assert.equal(applySpellSetting(atlas, p, { ...defaultSettings, spell: true }), p);
  const finished: Progress = { ...p, session: { ...sess, finished: 3000 } };
  assert.equal(applySpellSetting(atlas, finished, { ...defaultSettings, spell: false }), finished);
});

test("sanitizeSession drops removed word IDs, adjusts index/pending, and returns null when empty", () => {
  const a = w("harbor", "n. 港口");
  const b = w("island", "n. 岛屿");
  const c = w("jungle", "n. 丛林");
  const d = w("kelp", "n. 海带");
  const atlas = atlasOf([a, b, c, d]);

  // Deleted step before index shifts index down and keeps pending
  const shifted = sanitizeSession(atlas, {
    id: "s3",
    started: 100,
    index: 2,
    graded: {},
    newIds: ["gone", b.id],
    reviewIds: [a.id],
    pending: { correct: true, value: b.id },
    steps: [
      { id: "gone", kind: "intro" },
      { id: a.id, kind: "intro" },
      { id: b.id, kind: "meaning", options: [b.id, "gone", a.id, c.id] },
    ],
  });
  assert.ok(shifted);
  assert.equal(shifted.steps.length, 2);
  assert.equal(shifted.index, 1);
  assert.deepEqual(shifted.pending, { correct: true, value: b.id });
  assert.deepEqual(shifted.newIds, [b.id]);
  if (shifted.steps[1].kind !== "intro") {
    assert.ok(!shifted.steps[1].options?.includes("gone"), "invalid option IDs are refreshed");
    assert.ok(shifted.steps[1].options?.includes(b.id));
  }

  // Deleted active step clears pending and advances to next valid step
  const activeDropped = sanitizeSession(atlas, {
    id: "s4",
    started: 100,
    index: 1,
    graded: {},
    newIds: [],
    reviewIds: [a.id, "gone", b.id],
    pending: { correct: false, value: "x" },
    steps: [
      { id: a.id, kind: "intro" },
      { id: "gone", kind: "spell" },
      { id: b.id, kind: "intro" },
    ],
  });
  assert.ok(activeDropped);
  assert.equal(activeDropped.index, 1);
  assert.equal(activeDropped.steps[1].id, b.id);
  assert.equal(activeDropped.pending, undefined);

  // All steps missing -> null
  const empty = sanitizeSession(atlas, {
    id: "s5",
    started: 100,
    index: 0,
    graded: {},
    newIds: [],
    reviewIds: ["gone"],
    steps: [{ id: "gone", kind: "intro" }],
  });
  assert.equal(empty, null);
});

test("manually marked known words are skipped by nextNew and dueIds, while FSRS mastered cards stay due", () => {
  const knownNew = w("lantern", "n. 灯笼");
  const fresh = w("meadow", "n. 草地");
  const knownDue = w("nebula", "n. 星云");
  const masteredDue = w("orchard", "n. 果园");
  const atlas = atlasOf([knownNew, fresh, knownDue, masteredDue]);
  const now = 1_700_000_000_000;

  const p: Progress = {
    ...emptyProgress("test"),
    known: [knownNew.id, knownDue.id],
    cards: {
      [knownDue.id]: dueCard(now - 60_000),
      // FSRS auto-graduated / mastered card (s >= 21, st === 2) that is due again: MUST remain due!
      [masteredDue.id]: { ...dueCard(now - 30_000), s: 35, st: 2 },
    },
  };

  assert.deepEqual(nextNew(atlas, p, defaultSettings, 5), [fresh.id], "nextNew excludes manually known words");
  assert.deepEqual(dueIds(p, now), [masteredDue.id], "dueIds excludes manually known words but keeps FSRS mastered cards");

  const plan = todayPlan(atlas, p, defaultSettings, now);
  assert.deepEqual(plan.fresh, [fresh.id]);
  assert.deepEqual(plan.due, [masteredDue.id]);
});

test("answer records first-attempt grades into revlog, skips retries, and caps at 5000", () => {
  const a = w("prism", "n. 棱镜");
  const b = w("quartz", "n. 石英");
  const c = w("ripple", "n. 涟漪");
  const d = w("summit", "n. 顶峰");
  const atlas = atlasOf([a, b, c, d]);

  const step1 = { id: a.id, kind: "meaning" as const, options: [a.id, b.id, c.id, d.id] };
  const step2 = { id: b.id, kind: "meaning" as const, options: [b.id, a.id, c.id, d.id] };
  const retryStep = { id: b.id, kind: "listen" as const, retry: true, options: [b.id, a.id, c.id, d.id] };

  store.progress(() => ({
    ...emptyProgress("test-revlog"),
    session: {
      id: "s-rev",
      started: 1000,
      index: 0,
      graded: {},
      newIds: [a.id, b.id],
      reviewIds: [],
      steps: [step1, step2],
    },
  }));

  const before = Date.now();
  answer(atlas, step1, true, Rating.Good, a.id);
  answer(atlas, step2, false, Rating.Again, c.id);
  // Retry for b must NOT append a second revlog entry
  answer(atlas, retryStep, true, Rating.Good, b.id);
  const after = Date.now();

  const log = store.get().progress.revlog ?? [];
  assert.equal(log.length, 2, "only first attempts are recorded in revlog");
  assert.equal(log[0].id, a.id);
  assert.equal(log[0].g, Rating.Good);
  assert.ok(log[0].at >= before && log[0].at <= after);
  assert.equal(log[1].id, b.id);
  assert.equal(log[1].g, Rating.Again);

  // Cap at REVLOG_MAX (5000)
  const fullLog = Array.from({ length: REVLOG_MAX }, (_, i) => ({ id: `old${i}`, g: Rating.Good as Grade, at: i + 1 }));
  const step3 = { id: c.id, kind: "meaning" as const, options: [c.id, a.id, b.id, d.id] };
  store.progress((p) => ({
    ...p,
    revlog: fullLog,
    session: {
      id: "s-cap",
      started: 2000,
      index: 0,
      graded: {},
      newIds: [c.id],
      reviewIds: [],
      steps: [step3],
    },
  }));
  answer(atlas, step3, true, Rating.Easy, c.id);
  const capped = store.get().progress.revlog ?? [];
  assert.equal(capped.length, REVLOG_MAX);
  assert.equal(capped[0].id, "old1", "oldest entry evicted when cap exceeded");
  assert.equal(capped[REVLOG_MAX - 1].id, c.id);
  assert.equal(capped[REVLOG_MAX - 1].g, Rating.Easy);
});

test("Indonesian multi-word meaning 'rumah sakit' stays whole and does not collide with 'sakit'", () => {
  const clinic = w("clinic", "n. klinik; rumah sakit", 0, { translated: true });
  const sick = w("sick", "n. sakit", 0, { translated: true });
  const school = w("school", "n. sekolah", 0, { translated: true });
  const market = w("market", "n. pasar", 0, { translated: true });
  const atlas = atlasOf([clinic, sick, school, market]);
  const options = distractors(atlas, clinic, "meaning", 1);
  assert.equal(options.length, 4, "all 3 distinct Indonesian words should be eligible distractors");
  assert.ok(options.includes(sick.id), "'rumah sakit' must not strip 'rumah' and collide with 'sakit'");
});

test("Indonesian single-word meanings are kept and still detect duplicates", () => {
  const chair = w("chair", "n. kursi", 0, { translated: true });
  const seat = w("seat", "kursi", 0, { translated: true });
  const table = w("table", "n. meja", 0, { translated: true });
  const lamp = w("lamp", "n. lampu", 0, { translated: true });
  const atlas = atlasOf([chair, seat, table, lamp]);
  const options = distractors(atlas, chair, "meaning", 1);
  assert.ok(!options.includes(seat.id), "single-word meaning 'kursi' without POS must not be stripped to empty");
});

test("Indonesian shared second equivalent after semicolon excludes distractor, while comma does not split", () => {
  const car = w("car", "n. mobil; kendaraan", 0, { translated: true });
  const vehicle = w("vehicle", "n. kendaraan", 0, { translated: true });
  const quick = w("quick", "adj. cepat, tangkas", 0, { translated: true });
  const agile = w("agile", "adj. tangkas", 0, { translated: true });
  const atlas = atlasOf([car, vehicle, quick, agile]);
  const carOpts = distractors(atlas, car, "meaning", 1);
  assert.ok(!carOpts.includes(vehicle.id), "shared second equivalent 'kendaraan' must exclude vehicle");

  const quickOpts = distractors(atlas, quick, "meaning", 1);
  assert.ok(quickOpts.includes(agile.id), "comma inside Indonesian meaning must not split equivalents");
});

test("Indonesian text in parentheses is ignored when comparing meanings", () => {
  const bank = w("bank", "n. bank (lembaga keuangan); tepi sungai", 0, { translated: true });
  const vault = w("vault", "n. bank", 0, { translated: true });
  const river = w("river", "n. sungai", 0, { translated: true });
  const bridge = w("bridge", "n. jembatan", 0, { translated: true });
  const atlas = atlasOf([bank, vault, river, bridge]);
  const options = distractors(atlas, bank, "meaning", 1);
  assert.ok(!options.includes(vault.id), "parenthetical note '(lembaga keuangan)' must be ignored when comparing");
});

test("untranslated English definitions are treated as one segment per sense without splitting on semicolon or comma", () => {
  const hospital = w("hospital", "n. a large building; a place for treatment, esp. surgery", 0, { translated: false });
  const building = w("building", "n. a large building", 0, { translated: false });
  const school = w("school", "n. a place where children are educated", 0, { translated: false });
  const park = w("park", "n. an area of public land", 0, { translated: false });
  const atlas = atlasOf([hospital, building, school, park]);
  const options = distractors(atlas, hospital, "meaning", 1);
  assert.equal(options.length, 4);
  assert.ok(options.includes(building.id), "untranslated English definition must not split on ';'");
});

test("shared second sense in WordRef.more excludes distractor in either direction", () => {
  const spring = w("spring", "n. musim semi; pegas", 0, { more: "n. mata air", translated: true });
  const fountain = w("fountain", "n. air mancur", 0, { more: "n. mata air", translated: true });
  const well = w("well", "n. sumur", 0, { more: "n. musim semi", translated: true });
  const autumn = w("autumn", "n. musim gugur", 0, { translated: true });
  const winter = w("winter", "n. musim dingin", 0, { translated: true });
  const atlas = atlasOf([spring, fountain, well, autumn, winter]);
  const options = distractors(atlas, spring, "meaning", 1);
  assert.ok(!options.includes(fountain.id), "fountain shares 'mata air' via more with spring.more");
  assert.ok(!options.includes(well.id), "well shares 'musim semi' via more with spring.zh");
  assert.ok(options.includes(autumn.id));
  assert.ok(options.includes(winter.id));
});

test("mixed translated/untranslated pool only picks same translated state and never empty text for meaning quizzes", () => {
  const tr1 = w("library", "n. perpustakaan", 0, { translated: true });
  const tr2 = w("hospital", "n. rumah sakit", 0, { translated: true });
  const tr3 = w("market", "n. pasar", 0, { translated: true });
  const tr4 = w("school", "n. sekolah", 0, { translated: true });
  const trEmpty = w("ghost", "", 0, { translated: true });
  const en1 = w("bridge", "n. a structure built over a river", 0, { translated: false });
  const en2 = w("tunnel", "n. an underground passage", 0, { translated: false });
  const en3 = w("tower", "n. a tall narrow building", 0, { translated: false });
  const en4 = w("castle", "n. a large strong building", 0, { translated: false });
  const enEmpty = w("void", "   ", 0, { translated: false });
  const atlas = atlasOf([tr1, tr2, tr3, tr4, trEmpty, en1, en2, en3, en4, enEmpty]);

  const trOpts = distractors(atlas, tr1, "meaning", 1);
  assert.equal(trOpts.length, 4);
  for (const id of trOpts) {
    const item = atlas.byId.get(id)!;
    assert.equal(item.translated, true, "translated meaning quiz must only include translated options");
    assert.ok(item.zh.trim().length > 0, "meaning options must never be empty");
  }

  const enOpts = distractors(atlas, en1, "meaning", 1);
  assert.equal(enOpts.length, 4);
  for (const id of enOpts) {
    const item = atlas.byId.get(id)!;
    assert.equal(item.translated, false, "untranslated meaning quiz must only include untranslated options");
    assert.ok(item.zh.trim().length > 0, "meaning options must never be empty");
  }
});

test("buildSession and applySpellSetting fall back from meaning to picture/listen when <3 distractors or empty meaning", () => {
  // Pool with only 2 translated words (fewer than 3 distractors) and 4 untranslated words,
  // plus empty-meaning words (simulating failed i18n index load).
  const trNoImg = w("alpha", "n. alfa", 0, { translated: true });
  const trWithImg = w("beta", "n. beta", 1, { translated: true });
  const emptyWords = Array.from({ length: 12 }, (_, i) =>
    w(`empty${i}`, "", i % 2 === 0 ? 1 : 0, { translated: false }),
  );
  const atlas = atlasOf([trNoImg, trWithImg, ...emptyWords]);
  const p = emptyProgress("test");
  const s = { ...defaultSettings, dailyNew: 20, spell: false };

  const sess = buildSession(atlas, p, s, { ids: [trNoImg.id, trWithImg.id, ...emptyWords.map((x) => x.id)] });
  const quizSteps = sess.steps.filter((st): st is Extract<typeof st, { kind: "meaning" | "picture" | "listen" | "spell" }> => st.kind !== "intro");
  assert.ok(quizSteps.length > 0);
  for (const st of quizSteps) {
    assert.notEqual(st.kind, "meaning", `step for ${st.id} must not be meaning when <3 distractors or empty meaning`);
    assert.equal(st.options?.length, 4, `fallback step for ${st.id} should have 4 word options`);
    const ref = atlas.byId.get(st.id)!;
    if (!(ref.media & 1)) {
      assert.equal(st.kind, "listen", "word without image must fall back to listen");
    } else {
      assert.ok(st.kind === "picture" || st.kind === "listen", "word with image must fall back to picture or listen");
    }
  }

  // applySpellSetting must also avoid meaning when rewriting spell steps
  const spellSess: ActiveSession = {
    id: "s-spell-fallback",
    started: 12345,
    index: 0,
    graded: {},
    newIds: [],
    reviewIds: [trNoImg.id, trWithImg.id, ...emptyWords.map((x) => x.id)],
    steps: [trNoImg, trWithImg, ...emptyWords].map((x) => ({ id: x.id, kind: "spell" as const })),
  };
  const rewritten = applySpellSetting(atlas, { ...p, session: spellSess }, { ...defaultSettings, spell: false });
  assert.ok(rewritten.session);
  for (const st of rewritten.session.steps) {
    assert.notEqual(st.kind, "spell");
    assert.notEqual(st.kind, "meaning", `rewritten step for ${st.id} must not be meaning`);
    if (st.kind !== "intro") {
      assert.equal(st.options?.length, 4);
    }
  }
});

test("sanitizeSession rebuilds unanswered meaning steps with mixed translated, empty, or duplicate meanings and keeps valid sessions identical", () => {
  const tr1 = w("apple", "n. apel", 0, { translated: true });
  const tr2 = w("banana", "n. pisang", 0, { translated: true });
  const tr3 = w("mango", "n. mangga", 0, { translated: true });
  const tr4 = w("orange", "n. jeruk", 0, { translated: true });
  const trDup = w("pomelo", "n. jeruk", 0, { translated: true });
  const trEmpty = w("ghost", "   ", 0, { translated: true });
  const en1 = w("cherry", "n. a small round red fruit", 0, { translated: false });
  const en2 = w("date", "n. a sweet brown fruit", 0, { translated: false });
  const atlas = atlasOf([tr1, tr2, tr3, tr4, trDup, trEmpty, en1, en2]);

  // 1. Valid session returns the exact same object reference
  const valid: ActiveSession = {
    id: "s-valid",
    started: 1000,
    index: 0,
    graded: {},
    newIds: [tr1.id],
    reviewIds: [],
    steps: [{ id: tr1.id, kind: "meaning", options: [tr1.id, tr2.id, tr3.id, tr4.id] }],
  };
  assert.equal(sanitizeSession(atlas, valid), valid, "valid session must return the same object");

  // 2. Mixed translated, empty meaning, and shared meaning on unanswered steps are rebuilt;
  //    answered step (< index) and active pending step (=== index) stay untouched.
  const mixedSess: ActiveSession = {
    id: "s-lang-switch",
    started: 2000,
    index: 1,
    graded: { [tr1.id]: Rating.Good },
    newIds: [tr1.id, tr2.id, tr3.id, tr4.id],
    reviewIds: [],
    pending: { correct: true, value: tr2.id },
    steps: [
      { id: tr1.id, kind: "meaning", options: [tr1.id, tr2.id, en1.id, en2.id] }, // answered (i=0 < index): untouched
      { id: tr2.id, kind: "meaning", options: [tr2.id, trEmpty.id, en1.id, tr3.id] }, // pending (i=1 === index): untouched
      { id: tr3.id, kind: "meaning", options: [tr3.id, tr1.id, en1.id, en2.id] }, // unanswered mixed translated -> rebuilt
      { id: tr4.id, kind: "meaning", retry: true, options: [tr4.id, tr1.id, tr2.id, trEmpty.id] }, // unanswered empty -> rebuilt, retry kept
      { id: tr1.id, kind: "meaning", options: [tr1.id, tr4.id, trDup.id, tr2.id] }, // unanswered duplicate meaning (jeruk) -> rebuilt
    ],
  };

  const clean = sanitizeSession(atlas, mixedSess);
  assert.ok(clean);
  assert.equal(clean.index, 1);
  assert.deepEqual(clean.graded, mixedSess.graded);
  assert.deepEqual(clean.pending, mixedSess.pending);
  assert.deepEqual(
    clean.steps.map((s) => s.id),
    mixedSess.steps.map((s) => s.id),
    "step order and word IDs must stay unchanged",
  );
  // Answered and pending steps stay untouched
  assert.deepEqual(clean.steps[0], mixedSess.steps[0]);
  assert.deepEqual(clean.steps[1], mixedSess.steps[1]);

  // Rebuilt unanswered steps must have valid uniform translated non-empty distinct meanings
  for (const idx of [2, 3, 4]) {
    const st: Step = clean.steps[idx];
    if (st.kind !== "meaning") assert.fail(`step ${idx} should rebuild as valid meaning quiz`);
    assert.equal(st.options?.length, 4);
    assert.ok(st.options?.includes(st.id));
    for (const optId of st.options ?? []) {
      const ref = atlas.byId.get(optId)!;
      assert.equal(ref.translated, true, `step ${idx} option ${optId} must match translated state`);
      assert.ok(ref.zh.trim().length > 0, `step ${idx} option ${optId} must not be empty`);
    }
    assert.ok(
      !(st.options?.includes(tr4.id) && st.options?.includes(trDup.id)),
      `step ${idx} must not include both words meaning jeruk`,
    );
  }
  assert.equal(clean.steps[3].kind !== "intro" && clean.steps[3].retry, true, "retry flag must be preserved");
  assert.equal(clean.steps[2].kind !== "intro" && clean.steps[2].retry, undefined);

  // 3. When pool cannot supply 3 valid meaning distractors, unanswered meaning step falls back cleanly
  const tinyAtlas = atlasOf([tr1, tr2, en1, en2]);
  const fallbackSess: ActiveSession = {
    id: "s-legacy",
    started: 1000,
    index: 0,
    graded: {},
    newIds: [tr1.id],
    reviewIds: [],
    steps: [{ id: tr1.id, kind: "meaning", options: [tr1.id, tr2.id, en1.id, en2.id] }],
  };
  const rebuilt = sanitizeSession(tinyAtlas, fallbackSess);
  assert.ok(rebuilt);
  assert.notEqual(rebuilt.steps[0].kind, "meaning", "falls back when fewer than 3 same-language distractors exist");
});

