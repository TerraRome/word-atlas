#!/usr/bin/env node
/**
 * Batch-translate Word Atlas entries to Indonesian via the `agy` CLI.
 *
 * Usage:
 *   node scripts/translate-id.mjs --ids library,water
 *   node scripts/translate-id.mjs --ids-file data/translations/pilot-100.txt [--redo]
 *   node scripts/translate-id.mjs --next 20 [--batch-size 20] [--concurrency 2]
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  fingerprint,
  loadOriginalDataset,
  validateWordTranslation,
} from "./i18n-data-lib.mjs";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_MODEL = "gemini-4-neon-medium";
const DEFAULT_BATCH_SIZE = 20;
const DEFAULT_CONCURRENCY = 2;
const MAX_CONCURRENCY = 4;
const MAX_RETRIES = 2; // up to 2 retries = 3 total attempts
const DEFAULT_TIMEOUT_MS = 600_000;

const QUOTA_OR_AUTH_RE =
  /quota|rate[\s_-]?limit|\b429\b|resource[\s_-]?exhausted|sign[\s_-]?in|not[\s_-]?logged[\s_-]?in|unauthorized|unauthenticated|authentication|login\s+required|expired\s+token|out\s+of\s+credits?|insufficient\s+credits?|capacity/i;

function parseArgs(argv) {
  const opts = {
    rootDir: DEFAULT_ROOT,
    ids: null,
    idsFile: null,
    next: null,
    redo: false,
    batchSize: DEFAULT_BATCH_SIZE,
    concurrency: DEFAULT_CONCURRENCY,
    model: DEFAULT_MODEL,
    agyScript: null,
    timeoutMs: DEFAULT_TIMEOUT_MS,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--ids" && argv[i + 1]) {
      opts.ids = argv[++i]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === "--ids-file" && argv[i + 1]) {
      opts.idsFile = argv[++i];
    } else if (a === "--next" && argv[i + 1]) {
      opts.next = Number(argv[++i]);
    } else if (a === "--redo") {
      opts.redo = true;
    } else if (a === "--batch-size" && argv[i + 1]) {
      opts.batchSize = Number(argv[++i]);
    } else if (a === "--concurrency" && argv[i + 1]) {
      opts.concurrency = Number(argv[++i]);
    } else if (a === "--model" && argv[i + 1]) {
      opts.model = argv[++i];
    } else if (a === "--root" && argv[i + 1]) {
      opts.rootDir = path.resolve(argv[++i]);
    } else if (a === "--agy-script" && argv[i + 1]) {
      opts.agyScript = path.resolve(argv[++i]);
    } else if (a === "--timeout-ms" && argv[i + 1]) {
      opts.timeoutMs = Number(argv[++i]);
    } else if (a === "--help" || a === "-h") {
      console.log(
        "Usage: node scripts/translate-id.mjs (--ids a,b | --ids-file path | --next N) [--redo] [--batch-size 20] [--concurrency 2] [--model gemini-4-neon-medium]",
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown or incomplete argument: ${a}`);
    }
  }

  const selectors = [opts.ids !== null, opts.idsFile !== null, opts.next !== null].filter(Boolean).length;
  if (selectors !== 1) {
    throw new Error("Specify exactly one of --ids, --ids-file, or --next");
  }
  if (!Number.isInteger(opts.batchSize) || opts.batchSize < 1) {
    throw new Error("--batch-size must be a positive integer");
  }
  if (!Number.isInteger(opts.concurrency) || opts.concurrency < 1 || opts.concurrency > MAX_CONCURRENCY) {
    throw new Error(`--concurrency must be an integer between 1 and ${MAX_CONCURRENCY}`);
  }
  if (opts.next !== null && (!Number.isInteger(opts.next) || opts.next < 1)) {
    throw new Error("--next must be a positive integer");
  }
  return opts;
}

function readIdsFile(filePath, rootDir) {
  const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(rootDir, filePath);
  const raw = fs.readFileSync(resolved, "utf8");
  const ids = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    ids.push(trimmed);
  }
  return ids;
}

function loadExistingTranslations(rootDir) {
  const dir = path.join(rootDir, "data/translations/id");
  const map = new Map();
  if (!fs.existsSync(dir)) return map;
  for (const name of fs.readdirSync(dir)) {
    if (!/^\d+\.json$/.test(name)) continue;
    const data = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
    for (const [id, tr] of Object.entries(data)) {
      map.set(id, tr);
    }
  }
  return map;
}

function isValidCurrentTranslation(entry, tr) {
  if (!tr) return false;
  return validateWordTranslation(entry, tr, { checkFingerprint: true, prefix: entry.id }).ok;
}

function selectWords(opts, dataset, existing) {
  const { chunks, byId } = dataset;

  if (opts.next !== null) {
    const selected = [];
    for (const chunk of chunks) {
      for (const entry of chunk) {
        if (!opts.redo && isValidCurrentTranslation(entry, existing.get(entry.id))) {
          continue;
        }
        selected.push(entry);
        if (selected.length >= opts.next) return selected;
      }
    }
    return selected;
  }

  const requestedIds = opts.ids ?? readIdsFile(opts.idsFile, opts.rootDir);
  const seen = new Set();
  const selected = [];
  for (const id of requestedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const found = byId.get(id);
    if (!found) {
      throw new Error(`Unknown word id: "${id}"`);
    }
    if (!opts.redo && isValidCurrentTranslation(found.entry, existing.get(id))) {
      continue;
    }
    selected.push(found.entry);
  }
  return selected;
}

function buildWordPayload(entry) {
  return {
    id: entry.id,
    w: entry.w,
    cefr: entry.cefr ?? "",
    topic: entry.topic ?? "",
    senses: (entry.senses ?? []).map((s) => ({
      pos: s.pos ?? "",
      en: s.en ?? "",
      zh: s.zh ?? "",
    })),
    ex: (entry.ex ?? []).map((x) => ({
      en: x.en ?? "",
      zh: x.zh ?? "",
    })),
    col: entry.col ?? [],
    tip: entry.tip ?? "",
    note: entry.note ?? "",
  };
}

function buildPrompt(styleGuide, entries, retryErrorsById) {
  const wordPayloads = entries.map(buildWordPayload);
  const parts = [
    "You are translating IELTS vocabulary entries into Indonesian.",
    "IMPORTANT: Do NOT use any tools, do NOT read or write files, and do NOT run commands. Answer directly in a single message.",
    "Follow this style guide strictly:",
    "",
    "--- STYLE GUIDE ---",
    styleGuide.trim(),
    "--- END STYLE GUIDE ---",
    "",
    "OUTPUT FORMAT:",
    "- Return ONLY a single valid JSON object keyed by word `id`. No markdown fences, no commentary before or after the JSON.",
    "- Every word in the input list MUST be present as a key in the JSON object.",
    "- Each value must be an object with:",
    '  - "senses": array of strings, EXACT same length as input `senses`. 1 to 3 Indonesian equivalents separated by "; ". No part-of-speech prefix (no "n.", "v.", etc.). No Chinese characters.',
    '  - "ex": array of strings, EXACT same length as input `ex`. Natural Indonesian translation of each English example. No Chinese characters.',
    '  - "col": array of strings, EXACT same length as input `col`. Only the Indonesian meaning (no English, no "｜" or "|"). No Chinese characters.',
    '  - "tip": string (required whenever input `tip` is non-empty; 1-2 sentences, max ~200 chars, adapted for Indonesian learners, no Chinese characters).',
    '  - "note": string ONLY when input `note` is non-empty (omit "note" if input `note` is empty). No Chinese characters.',
    '  - "flag": optional short Indonesian reason ONLY if there is a real source conflict, no satisfactory equivalent, or sensitive word decision needed. Omit "flag" when there is no problem.',
  ];

  if (retryErrorsById && retryErrorsById.size > 0) {
    parts.push("", "PREVIOUS ATTEMPT ERRORS TO FIX:");
    for (const [id, errs] of retryErrorsById.entries()) {
      parts.push(`- ${id}: ${errs.join(" | ")}`);
    }
  }

  parts.push("", "WORDS TO TRANSLATE (JSON):", JSON.stringify(wordPayloads, null, 2));
  return parts.join("\n");
}

function parseAgyOutput(stdout) {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let resultObj = null;
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line);
      if (parsed && parsed.event === "result" && parsed.result) {
        resultObj = parsed.result;
      } else if (parsed && typeof parsed.status === "string" && "response" in parsed) {
        resultObj = parsed;
      }
    } catch {
      // ignore non-JSON lines
    }
  }
  return resultObj;
}

function isQuotaOrAuthError(text) {
  return Boolean(text && QUOTA_OR_AUTH_RE.test(text));
}

function callAgy(prompt, opts) {
  return new Promise((resolve) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-translate-"));
    const agyArgs = [
      "--model",
      opts.model,
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--disable-slash-commands",
      "--new-project",
    ];

    const cmd = opts.agyScript ? process.execPath : "agy";
    const args = opts.agyScript ? [opts.agyScript, ...agyArgs] : agyArgs;
    const startedAt = Date.now();

    const child = spawn(cmd, args, {
      cwd: tmpDir,
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer =
      opts.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill();
          }, opts.timeoutMs)
        : null;

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore transient Windows EPERM on temp dir cleanup
      }
    };

    child.on("error", (err) => {
      cleanup();
      resolve({
        ok: false,
        quotaError: false,
        error: `Failed to spawn ${cmd}: ${err.message}`,
        response: "",
        duration: (Date.now() - startedAt) / 1000,
        usage: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, total_tokens: 0 },
      });
    });

    child.on("close", (code) => {
      cleanup();
      const wallDuration = (Date.now() - startedAt) / 1000;
      const parsed = parseAgyOutput(stdout);
      const usage = parsed?.usage ?? {
        input_tokens: 0,
        output_tokens: 0,
        thinking_tokens: 0,
        total_tokens: 0,
      };
      const duration = typeof parsed?.duration_seconds === "number" ? parsed.duration_seconds : wallDuration;

      if (timedOut) {
        resolve({
          ok: false,
          quotaError: false,
          error: `agy timed out after ${opts.timeoutMs}ms`,
          response: "",
          duration,
          usage,
        });
        return;
      }

      const errorText = [parsed?.error, stderr.trim()].filter(Boolean).join(" | ");
      if (parsed && parsed.status === "SUCCESS" && code === 0) {
        resolve({
          ok: true,
          quotaError: false,
          error: "",
          response: parsed.response ?? "",
          duration,
          usage,
        });
        return;
      }

      const combinedErr = errorText || `agy exited with code ${code}`;
      resolve({
        ok: false,
        quotaError: isQuotaOrAuthError(combinedErr) || isQuotaOrAuthError(parsed?.response ?? ""),
        error: combinedErr,
        response: parsed?.response ?? "",
        duration,
        usage,
      });
    });

    const ndjson = JSON.stringify({ event: "user", message: { content: prompt } }) + "\n";
    child.stdin.on("error", () => {});
    child.stdin.end(ndjson, "utf8");
  });
}

function extractJsonObject(responseText) {
  let text = String(responseText ?? "").trim();
  const fenceMatch = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i.exec(text);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ok: true, data: parsed };
    }
    return { ok: false, error: "Response JSON must be an object keyed by word id" };
  } catch {
    const first = text.indexOf("{");
    const last = text.lastIndexOf("}");
    if (first >= 0 && last > first) {
      try {
        const parsed = JSON.parse(text.slice(first, last + 1));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return { ok: true, data: parsed };
        }
      } catch {
        // fall through
      }
    }
    return { ok: false, error: "Could not parse JSON object from model response" };
  }
}

function normalizeCandidate(entry, raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }
  const out = {
    src: fingerprint(entry),
    senses: raw.senses,
    ex: raw.ex,
    col: raw.col,
    tip: typeof raw.tip === "string" ? raw.tip.trim() : raw.tip,
  };
  const hasOrigNote = Boolean(entry.note && entry.note.trim());
  if (typeof raw.note === "string" && raw.note.trim()) {
    out.note = raw.note.trim();
  } else if (hasOrigNote && raw.note !== undefined) {
    out.note = raw.note;
  }
  if (typeof raw.flag === "string" && raw.flag.trim()) {
    out.flag = raw.flag.trim();
  }
  return out;
}

class ChunkWriter {
  constructor(rootDir, dataset) {
    this.dir = path.join(rootDir, "data/translations/id");
    this.dataset = dataset;
    this.queues = new Map();
  }

  saveEntries(validById) {
    if (validById.size === 0) return Promise.resolve();

    const byChunk = new Map();
    for (const [id, tr] of validById.entries()) {
      const info = this.dataset.byId.get(id);
      if (!info) continue;
      let list = byChunk.get(info.chunk);
      if (!list) {
        list = [];
        byChunk.set(info.chunk, list);
      }
      list.push([id, tr]);
    }

    const promises = [];
    for (const [chunkNum, items] of byChunk.entries()) {
      const prev = this.queues.get(chunkNum) ?? Promise.resolve();
      const next = prev.then(() => this._writeChunk(chunkNum, items));
      this.queues.set(chunkNum, next.catch(() => {}));
      promises.push(next);
    }
    return Promise.all(promises);
  }

  _writeChunk(chunkNum, items) {
    fs.mkdirSync(this.dir, { recursive: true });
    const targetPath = path.join(this.dir, `${chunkNum}.json`);
    const existing = fs.existsSync(targetPath)
      ? JSON.parse(fs.readFileSync(targetPath, "utf8"))
      : {};

    for (const [id, tr] of items) {
      existing[id] = tr;
    }

    // Preserve original word order within chunk
    const ordered = {};
    for (const entry of this.dataset.chunks[chunkNum]) {
      if (Object.prototype.hasOwnProperty.call(existing, entry.id)) {
        ordered[entry.id] = existing[entry.id];
      }
    }

    const tmpName = `${chunkNum}.json.tmp.${process.pid}.${crypto.randomBytes(6).toString("hex")}`;
    const tmpPath = path.join(this.dir, tmpName);
    fs.writeFileSync(tmpPath, JSON.stringify(ordered, null, 2) + "\n", "utf8");
    fs.renameSync(tmpPath, targetPath);
  }
}

function appendJsonl(logPath, record) {
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  fs.appendFileSync(logPath, JSON.stringify(record) + "\n", "utf8");
}

function chunkArray(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dataset = loadOriginalDataset(opts.rootDir);
  const existing = loadExistingTranslations(opts.rootDir);
  const styleGuidePath = path.join(opts.rootDir, "docs/translation-id.md");
  const styleGuide = fs.readFileSync(styleGuidePath, "utf8");
  const logPath = path.join(opts.rootDir, "output/translate-id.jsonl");

  const words = selectWords(opts, dataset, existing);
  if (words.length === 0) {
    console.log("Tidak ada kata yang perlu diterjemahkan.");
    return;
  }

  const batches = chunkArray(words, opts.batchSize);
  const writer = new ChunkWriter(opts.rootDir, dataset);

  const stats = {
    requested: words.length,
    saved: 0,
    failed: [],
    flagged: [],
    calls: 0,
    retries: 0,
    durationSeconds: 0,
    usage: {
      input_tokens: 0,
      output_tokens: 0,
      thinking_tokens: 0,
      total_tokens: 0,
    },
  };

  let nextBatchIdx = 0;
  let quotaStopError = null;

  async function processBatch(batchEntries) {
    let pending = batchEntries;
    let errorsById = new Map();

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      if (quotaStopError || pending.length === 0) break;
      if (attempt > 0) stats.retries++;

      const prompt = buildPrompt(styleGuide, pending, errorsById);
      const ids = pending.map((e) => e.id);
      const callRes = await callAgy(prompt, opts);

      stats.calls++;
      stats.durationSeconds += callRes.duration;
      stats.usage.input_tokens += callRes.usage.input_tokens ?? 0;
      stats.usage.output_tokens += callRes.usage.output_tokens ?? 0;
      stats.usage.thinking_tokens += callRes.usage.thinking_tokens ?? 0;
      stats.usage.total_tokens += callRes.usage.total_tokens ?? 0;

      if (!callRes.ok) {
        const resultLabel = callRes.quotaError ? "quota_stop" : "error";
        appendJsonl(logPath, {
          time: new Date().toISOString(),
          ids,
          duration: Number(callRes.duration.toFixed(3)),
          usage: callRes.usage,
          retries: attempt,
          result: resultLabel,
          saved: 0,
          failed: ids.length,
          error: callRes.error,
        });

        if (callRes.quotaError) {
          quotaStopError = callRes.error;
          return;
        }

        const nextErrors = new Map();
        for (const e of pending) {
          nextErrors.set(e.id, [callRes.error]);
        }
        errorsById = nextErrors;
        continue;
      }

      const parsedJson = extractJsonObject(callRes.response);
      if (!parsedJson.ok) {
        appendJsonl(logPath, {
          time: new Date().toISOString(),
          ids,
          duration: Number(callRes.duration.toFixed(3)),
          usage: callRes.usage,
          retries: attempt,
          result: "error",
          saved: 0,
          failed: ids.length,
          error: parsedJson.error,
        });
        const nextErrors = new Map();
        for (const e of pending) {
          nextErrors.set(e.id, [parsedJson.error]);
        }
        errorsById = nextErrors;
        continue;
      }

      const validMap = new Map();
      const nextPending = [];
      const nextErrors = new Map();

      for (const entry of pending) {
        if (!Object.prototype.hasOwnProperty.call(parsedJson.data, entry.id)) {
          nextPending.push(entry);
          nextErrors.set(entry.id, [`Missing word "${entry.id}" in JSON response`]);
          continue;
        }
        const candidate = normalizeCandidate(entry, parsedJson.data[entry.id]);
        const check = validateWordTranslation(entry, candidate, {
          checkFingerprint: true,
          prefix: entry.id,
        });
        if (check.ok) {
          validMap.set(entry.id, candidate);
          if (check.flag !== null) {
            stats.flagged.push({ id: entry.id, flag: check.flag });
          }
        } else {
          nextPending.push(entry);
          nextErrors.set(entry.id, check.errors);
        }
      }

      await writer.saveEntries(validMap);
      stats.saved += validMap.size;

      appendJsonl(logPath, {
        time: new Date().toISOString(),
        ids,
        duration: Number(callRes.duration.toFixed(3)),
        usage: callRes.usage,
        retries: attempt,
        result: nextPending.length === 0 ? "ok" : "partial",
        saved: validMap.size,
        failed: nextPending.length,
        error: nextPending.length > 0 ? Object.fromEntries(nextErrors) : null,
      });

      pending = nextPending;
      errorsById = nextErrors;
    }

    if (!quotaStopError && pending.length > 0) {
      for (const entry of pending) {
        stats.failed.push({
          id: entry.id,
          errors: errorsById.get(entry.id) ?? ["Unknown validation error"],
        });
      }
    }
  }

  async function worker() {
    while (!quotaStopError) {
      const idx = nextBatchIdx++;
      if (idx >= batches.length) break;
      await processBatch(batches[idx]);
    }
  }

  const workerCount = Math.min(opts.concurrency, batches.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  // Recompute total translated words in dataset for projection
  const afterExisting = loadExistingTranslations(opts.rootDir);
  let totalValidNow = 0;
  for (const chunk of dataset.chunks) {
    for (const entry of chunk) {
      if (isValidCurrentTranslation(entry, afterExisting.get(entry.id))) {
        totalValidNow++;
      }
    }
  }
  const remainingWords = Math.max(0, dataset.index.count - totalValidNow);
  const divisor = Math.max(1, stats.saved);
  const projectionFactor = remainingWords / divisor;

  const summary = {
    requested: stats.requested,
    saved: stats.saved,
    failed: stats.failed.length,
    flagged: stats.flagged.length,
    calls: stats.calls,
    retries: stats.retries,
    duration_seconds: Number(stats.durationSeconds.toFixed(2)),
    usage: stats.usage,
    dataset_translated: totalValidNow,
    dataset_remaining: remainingWords,
    estimate_remaining: {
      note: "Perkiraan linear (estimate) berdasarkan rata-rata per kata yang berhasil pada sesi ini.",
      words: remainingWords,
      duration_seconds: Number((stats.durationSeconds * projectionFactor).toFixed(1)),
      input_tokens: Math.round(stats.usage.input_tokens * projectionFactor),
      output_tokens: Math.round(stats.usage.output_tokens * projectionFactor),
      thinking_tokens: Math.round(stats.usage.thinking_tokens * projectionFactor),
      total_tokens: Math.round(stats.usage.total_tokens * projectionFactor),
    },
  };

  console.log(JSON.stringify(summary, null, 2));

  if (stats.flagged.length > 0) {
    console.log("\nKata ditandai (flag):");
    for (const f of stats.flagged) {
      console.log(`  - ${f.id}: ${f.flag}`);
    }
  }

  if (stats.failed.length > 0) {
    console.error("\nKata gagal setelah retry (tidak disimpan):");
    for (const f of stats.failed) {
      console.error(`  - ${f.id}: ${f.errors.join(" | ")}`);
    }
  }

  if (quotaStopError) {
    console.error(`\nDihentikan karena kuota/rate-limit/sign-in: ${quotaStopError}`);
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
