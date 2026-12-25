import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const HAN_RE = /[\u4e00-\u9fff]/;
const POS_PREFIX_RE = /^(?:n|v|adj|adv|prep|conj|pron|det|interj|num|aux|phr)\.\s+/i;

/**
 * Deterministic short fingerprint of an original entry's English and Chinese text.
 * Shared by build and check scripts so any upstream text edit flags stale translations.
 */
export function fingerprint(entry) {
  const payload = [
    entry.w ?? "",
    (entry.senses ?? []).map((s) => [s.pos ?? "", s.en ?? "", s.zh ?? ""]),
    (entry.ex ?? []).map((x) => [x.en ?? "", x.zh ?? ""]),
    entry.col ?? [],
    entry.tip ?? "",
    entry.note ?? "",
  ];
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 12);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function formatMeaning(pos, text) {
  return pos ? `${pos} ${text}`.trim() : text.trim();
}

function loadOriginalDataset(rootDir) {
  const pubAtlas = path.join(rootDir, "public/atlas");
  const index = readJson(path.join(pubAtlas, "index.json"));
  const chunkCount = Math.ceil(index.count / index.chunk);
  const chunks = [];
  const byId = new Map();
  for (let n = 0; n < chunkCount; n++) {
    const list = readJson(path.join(pubAtlas, `entries/${n}.json`));
    chunks.push(list);
    for (const entry of list) {
      byId.set(entry.id, { entry, chunk: n });
    }
  }
  return { index, chunkCount, chunks, byId };
}

function loadTranslationSources(rootDir) {
  const srcDir = path.join(rootDir, "data/translations/id");
  const files = new Map();
  if (!fs.existsSync(srcDir)) return files;
  for (const name of fs.readdirSync(srcDir).sort()) {
    if (!name.endsWith(".json")) continue;
    files.set(name, readJson(path.join(srcDir, name)));
  }
  return files;
}

/**
 * Computes the deterministic generated files for `public/atlas/i18n/id/`
 * from the original dataset and `data/translations/id/`.
 */
export function computeGeneratedFiles(rootDir) {
  const { index, chunkCount, chunks } = loadOriginalDataset(rootDir);
  const srcFiles = loadTranslationSources(rootDir);

  const indexObj = {};
  const generatedChunks = [];
  let translated = 0;

  for (let n = 0; n < chunkCount; n++) {
    const srcChunk = srcFiles.get(`${n}.json`) ?? {};
    const outChunk = {};

    for (const entry of chunks[n]) {
      const tr = srcChunk[entry.id];
      const hasSenses = tr && Array.isArray(tr.senses) && tr.senses.length === entry.senses.length;

      if (tr && hasSenses) {
        translated++;
        const first = formatMeaning(entry.senses[0].pos, tr.senses[0] ?? "");
        const more = entry.senses
          .slice(1)
          .map((s, i) => formatMeaning(s.pos, tr.senses[i + 1] ?? ""))
          .join("|");
        indexObj[entry.id] = [first, more, 1];

        const runtimeEntry = {
          senses: tr.senses,
          ex: Array.isArray(tr.ex) ? tr.ex : [],
          col: Array.isArray(tr.col) ? tr.col : [],
          tip: typeof tr.tip === "string" ? tr.tip : "",
        };
        if (typeof tr.note === "string" && tr.note.trim()) {
          runtimeEntry.note = tr.note;
        }
        outChunk[entry.id] = runtimeEntry;
      } else {
        const first = formatMeaning(entry.senses[0]?.pos ?? "", entry.senses[0]?.en ?? "");
        const more = entry.senses
          .slice(1)
          .map((s) => formatMeaning(s.pos ?? "", s.en ?? ""))
          .join("|");
        indexObj[entry.id] = [first, more, 0];
      }
    }

    generatedChunks.push({ chunk: n, json: JSON.stringify(outChunk) });
  }

  return {
    total: index.count,
    translated,
    indexJson: JSON.stringify(indexObj),
    chunks: generatedChunks,
  };
}

/**
 * Writes `public/atlas/i18n/id/index.json` and `public/atlas/i18n/id/entries/N.json`.
 * Never touches original dataset files.
 */
export function buildI18nData(rootDir) {
  const { total, translated, indexJson, chunks } = computeGeneratedFiles(rootDir);
  const outRoot = path.join(rootDir, "public/atlas/i18n/id");
  const entriesDir = path.join(outRoot, "entries");
  fs.mkdirSync(entriesDir, { recursive: true });

  fs.writeFileSync(path.join(outRoot, "index.json"), indexJson, "utf8");

  const expectedNames = new Set();
  for (const { chunk, json } of chunks) {
    const name = `${chunk}.json`;
    expectedNames.add(name);
    fs.writeFileSync(path.join(entriesDir, name), json, "utf8");
  }

  for (const existing of fs.readdirSync(entriesDir)) {
    if (existing.endsWith(".json") && !expectedNames.has(existing)) {
      fs.unlinkSync(path.join(entriesDir, existing));
    }
  }

  return {
    total,
    translated,
    chunks: chunks.length,
    indexBytes: Buffer.byteLength(indexJson, "utf8"),
  };
}

function countEquivalents(senseText) {
  const stripped = senseText.replace(/\([^)]*\)/g, "");
  const parts = stripped.split(";");
  if (parts.some((p) => !p.trim())) return 0;
  return parts.length;
}

/**
 * Validates `data/translations/id/` against the original dataset and verifies
 * `public/atlas/i18n/id/` generated files are present and up to date.
 */
export function checkTranslations(rootDir, { final = false } = {}) {
  const { index, chunkCount, byId } = loadOriginalDataset(rootDir);
  const srcFiles = loadTranslationSources(rootDir);
  const errors = [];
  const flaggedWords = [];
  const seenIds = new Set();

  const fail = (code, detail) => {
    errors.push(`[${code}] ${detail}`);
  };

  for (const [fileName, data] of srcFiles.entries()) {
    const m = /^(\d+)\.json$/.exec(fileName);
    const chunkNum = m ? Number(m[1]) : -1;
    if (!m || chunkNum < 0 || chunkNum >= chunkCount) {
      fail("unknown-chunk", `data/translations/id/${fileName} does not match any dataset chunk`);
      continue;
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      fail("invalid-format", `data/translations/id/${fileName} must be an object keyed by word id`);
      continue;
    }

    for (const [id, tr] of Object.entries(data)) {
      const orig = byId.get(id);
      if (!orig) {
        fail("unknown-id", `${fileName}: unknown word id "${id}"`);
        continue;
      }
      if (orig.chunk !== chunkNum) {
        fail("wrong-chunk", `${fileName}: word "${id}" belongs in chunk ${orig.chunk}.json`);
        continue;
      }
      if (seenIds.has(id)) {
        fail("duplicate-id", `${fileName}: duplicate word id "${id}"`);
        continue;
      }
      seenIds.add(id);

      const { entry } = orig;
      if (!tr || typeof tr !== "object" || Array.isArray(tr)) {
        fail("invalid-format", `${fileName}:${id}: translation must be an object`);
        continue;
      }

      // Fingerprint
      if (typeof tr.src !== "string" || !tr.src.trim()) {
        fail("empty-field", `${fileName}:${id}: missing or empty src fingerprint`);
      } else {
        const expectedSrc = fingerprint(entry);
        if (tr.src !== expectedSrc) {
          fail("stale-fingerprint", `${fileName}:${id}: src "${tr.src}" != expected "${expectedSrc}"`);
        }
      }

      // Senses
      if (!Array.isArray(tr.senses)) {
        fail("length-mismatch", `${fileName}:${id}: senses must be an array`);
      } else {
        if (tr.senses.length !== entry.senses.length) {
          fail("length-mismatch", `${fileName}:${id}: senses length ${tr.senses.length} != ${entry.senses.length}`);
        }
        tr.senses.forEach((s, i) => {
          if (typeof s !== "string" || !s.trim()) {
            fail("empty-field", `${fileName}:${id}: senses[${i}] is empty`);
            return;
          }
          if (HAN_RE.test(s)) {
            fail("chinese-text", `${fileName}:${id}: senses[${i}] contains Chinese characters`);
          }
          if (POS_PREFIX_RE.test(s.trim())) {
            fail("pos-in-sense", `${fileName}:${id}: senses[${i}] should not include part-of-speech label`);
          }
          const count = countEquivalents(s);
          if (count < 1 || count > 3) {
            fail("sense-count", `${fileName}:${id}: senses[${i}] has ${count} equivalents (expected 1-3)`);
          }
        });
      }

      // Examples
      if (!Array.isArray(tr.ex)) {
        fail("length-mismatch", `${fileName}:${id}: ex must be an array`);
      } else {
        if (tr.ex.length !== entry.ex.length) {
          fail("length-mismatch", `${fileName}:${id}: ex length ${tr.ex.length} != ${entry.ex.length}`);
        }
        tr.ex.forEach((x, i) => {
          if (typeof x !== "string" || !x.trim()) {
            fail("empty-field", `${fileName}:${id}: ex[${i}] is empty`);
            return;
          }
          if (HAN_RE.test(x)) {
            fail("chinese-text", `${fileName}:${id}: ex[${i}] contains Chinese characters`);
          }
        });
      }

      // Collocations
      if (!Array.isArray(tr.col)) {
        fail("length-mismatch", `${fileName}:${id}: col must be an array`);
      } else {
        if (tr.col.length !== entry.col.length) {
          fail("length-mismatch", `${fileName}:${id}: col length ${tr.col.length} != ${entry.col.length}`);
        }
        tr.col.forEach((c, i) => {
          if (typeof c !== "string" || !c.trim()) {
            fail("empty-field", `${fileName}:${id}: col[${i}] is empty`);
            return;
          }
          if (HAN_RE.test(c)) {
            fail("chinese-text", `${fileName}:${id}: col[${i}] contains Chinese characters`);
          }
          if (/[｜|]/.test(c)) {
            fail("col-separator", `${fileName}:${id}: col[${i}] must contain only Indonesian meaning without separator`);
          }
        });
      }

      // Tip
      const hasOrigTip = Boolean(entry.tip && entry.tip.trim());
      if (hasOrigTip && (typeof tr.tip !== "string" || !tr.tip.trim())) {
        fail("empty-field", `${fileName}:${id}: tip is empty`);
      } else if (typeof tr.tip === "string" && HAN_RE.test(tr.tip)) {
        fail("chinese-text", `${fileName}:${id}: tip contains Chinese characters`);
      }

      // Note
      const hasOrigNote = Boolean(entry.note && entry.note.trim());
      if (hasOrigNote && (typeof tr.note !== "string" || !tr.note.trim())) {
        fail("empty-field", `${fileName}:${id}: note is required because original entry has a note`);
      } else if (tr.note !== undefined) {
        if (typeof tr.note !== "string" || !tr.note.trim()) {
          fail("empty-field", `${fileName}:${id}: note is empty`);
        } else if (HAN_RE.test(tr.note)) {
          fail("chinese-text", `${fileName}:${id}: note contains Chinese characters`);
        }
      }

      // Flag
      if (tr.flag !== undefined) {
        if (typeof tr.flag !== "string" || !tr.flag.trim()) {
          fail("empty-field", `${fileName}:${id}: flag is empty`);
        } else {
          if (HAN_RE.test(tr.flag)) {
            fail("chinese-text", `${fileName}:${id}: flag contains Chinese characters`);
          }
          flaggedWords.push({ id, flag: tr.flag });
        }
      }
    }
  }

  // Verify generated files exist and match deterministic build output
  const expected = computeGeneratedFiles(rootDir);
  const outRoot = path.join(rootDir, "public/atlas/i18n/id");
  const indexPath = path.join(outRoot, "index.json");
  if (!fs.existsSync(indexPath)) {
    fail("missing-generated", "public/atlas/i18n/id/index.json is missing (run npm run build:i18n-data)");
  } else if (fs.readFileSync(indexPath, "utf8") !== expected.indexJson) {
    fail("stale-generated", "public/atlas/i18n/id/index.json is stale (run npm run build:i18n-data)");
  }

  const entriesDir = path.join(outRoot, "entries");
  const expectedChunkNames = new Set();
  for (const { chunk, json } of expected.chunks) {
    const name = `${chunk}.json`;
    expectedChunkNames.add(name);
    const p = path.join(entriesDir, name);
    if (!fs.existsSync(p)) {
      fail("missing-generated", `public/atlas/i18n/id/entries/${name} is missing`);
    } else if (fs.readFileSync(p, "utf8") !== json) {
      fail("stale-generated", `public/atlas/i18n/id/entries/${name} is stale`);
    }
  }
  if (fs.existsSync(entriesDir)) {
    for (const name of fs.readdirSync(entriesDir)) {
      if (name.endsWith(".json") && !expectedChunkNames.has(name)) {
        fail("stale-generated", `public/atlas/i18n/id/entries/${name} is unexpected`);
      }
    }
  }

  const translated = seenIds.size;
  const untranslated = index.count - translated;
  if (final && untranslated > 0) {
    fail("untranslated-words", `${untranslated} word(s) remain untranslated (--final mode)`);
  }

  return {
    ok: errors.length === 0,
    total: index.count,
    translated,
    untranslated,
    flagged: flaggedWords.length,
    flaggedWords,
    errors,
  };
}
