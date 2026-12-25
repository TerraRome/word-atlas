#!/usr/bin/env node
/**
 * Generate a self-contained Indonesian HTML review page for a list of word IDs.
 *
 * Usage:
 *   node scripts/review-page.mjs --ids-file data/translations/pilot-100.txt --name pilot-100 [--media-root path]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadOriginalDataset } from "./i18n-data-lib.mjs";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const TOPIC_ID = {
  education: "Pendidikan",
  work: "Pekerjaan",
  technology: "Teknologi",
  science: "Sains",
  environment: "Lingkungan",
  health: "Kesehatan",
  society: "Masyarakat",
  government: "Pemerintahan",
  economy: "Ekonomi",
  media: "Media",
  arts: "Seni",
  travel: "Perjalanan",
  city: "Kota",
  nature: "Alam",
  daily: "Sehari-hari",
  emotion: "Emosi",
  thinking: "Pemikiran",
  sport: "Olahraga",
  history: "Sejarah",
};

function parseArgs(argv) {
  const opts = {
    rootDir: DEFAULT_ROOT,
    ids: null,
    idsFile: null,
    name: "pilot",
    mediaRoot: null,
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
    } else if (a === "--name" && argv[i + 1]) {
      opts.name = argv[++i].trim();
    } else if (a === "--media-root" && argv[i + 1]) {
      opts.mediaRoot = path.resolve(argv[++i]);
    } else if (a === "--root" && argv[i + 1]) {
      opts.rootDir = path.resolve(argv[++i]);
    } else {
      throw new Error(`Unknown or incomplete argument: ${a}`);
    }
  }

  if (!opts.ids && !opts.idsFile) {
    throw new Error("Specify --ids or --ids-file");
  }
  if (!opts.name || /[/\\]/.test(opts.name)) {
    throw new Error("Invalid --name");
  }
  return opts;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function readIds(opts) {
  if (opts.ids) return opts.ids;
  const resolved = path.isAbsolute(opts.idsFile)
    ? opts.idsFile
    : path.resolve(opts.rootDir, opts.idsFile);
  return fs
    .readFileSync(resolved, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

function loadTranslations(rootDir) {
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

function englishCol(rawCol) {
  const idx = rawCol.search(/[｜|]/);
  return (idx >= 0 ? rawCol.slice(0, idx) : rawCol).trim();
}

function loadThumbDataUri(mediaRoot, id) {
  const filePath = path.join(mediaRoot, "thumb", `${id}.webp`);
  if (!fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  return `data:image/webp;base64,${buf.toString("base64")}`;
}

function renderCard(entry, tr, thumbUri) {
  const cefr = entry.cefr ?? "";
  const topicLabel = TOPIC_ID[entry.topic] ?? entry.topic ?? "";
  const isFlagged = Boolean(tr?.flag);
  const ipaParts = [];
  if (entry.uk) ipaParts.push(`UK ${entry.uk}`);
  if (entry.us && entry.us !== entry.uk) ipaParts.push(`US ${entry.us}`);
  const ipaText = ipaParts.join(" · ");

  const sensesHtml = (entry.senses ?? [])
    .map((s, i) => {
      const idText = tr?.senses?.[i] ?? "(belum diterjemahkan)";
      return `<li><span class="pos">${escapeHtml(s.pos)}</span> <strong class="id-sense">${escapeHtml(idText)}</strong><div class="en-def">${escapeHtml(s.en)}</div></li>`;
    })
    .join("");

  const exHtml = (entry.ex ?? [])
    .map((x, i) => {
      const idEx = tr?.ex?.[i] ?? "(belum diterjemahkan)";
      return `<li><div class="ex-en">${escapeHtml(x.en)}</div><div class="ex-id">${escapeHtml(idEx)}</div></li>`;
    })
    .join("");

  const colHtml = (entry.col ?? [])
    .map((c, i) => {
      const enC = englishCol(c);
      const idC = tr?.col?.[i] ?? "(belum diterjemahkan)";
      return `<li><span class="col-en">${escapeHtml(enC)}</span> <span class="col-sep">&mdash;</span> <span class="col-id">${escapeHtml(idC)}</span></li>`;
    })
    .join("");

  const tipHtml = tr?.tip
    ? `<section class="block"><h3>Tips</h3><p>${escapeHtml(tr.tip)}</p></section>`
    : "";

  const noteHtml = tr?.note
    ? `<section class="block note-box"><h3>Catatan</h3><p>${escapeHtml(tr.note)}</p></section>`
    : "";

  const flagHtml = isFlagged
    ? `<div class="flag-badge" role="status"><strong>Perlu dicek:</strong> ${escapeHtml(tr.flag)}</div>`
    : "";

  const thumbHtml = thumbUri
    ? `<img class="thumb" src="${thumbUri}" alt="${escapeHtml(entry.w)}" loading="lazy" width="72" height="72">`
    : "";

  const searchBlob = [
    entry.w,
    entry.id,
    cefr,
    topicLabel,
    ...(entry.senses ?? []).map((s) => s.en),
    ...(tr?.senses ?? []),
    ...(entry.ex ?? []).map((x) => x.en),
    ...(tr?.ex ?? []),
    ...(entry.col ?? []).map(englishCol),
    ...(tr?.col ?? []),
    tr?.tip ?? "",
    tr?.note ?? "",
    tr?.flag ?? "",
  ]
    .join(" ")
    .toLowerCase();

  return `<article class="card${isFlagged ? " is-flagged" : ""}" data-cefr="${escapeHtml(cefr)}" data-flagged="${isFlagged ? "1" : "0"}" data-search="${escapeHtml(searchBlob)}">
  <header class="card-head">
    ${thumbHtml}
    <div class="head-text">
      <div class="title-row">
        <h2>${escapeHtml(entry.w)}</h2>
        <span class="badge cefr cefr-${escapeHtml(cefr.toLowerCase())}">${escapeHtml(cefr)}</span>
        <span class="badge topic">${escapeHtml(topicLabel)}</span>
      </div>
      ${ipaText ? `<div class="ipa">${escapeHtml(ipaText)}</div>` : ""}
    </div>
  </header>
  ${flagHtml}
  <section class="block">
    <h3>Arti</h3>
    <ol class="senses">${sensesHtml}</ol>
  </section>
  ${exHtml ? `<section class="block"><h3>Contoh kalimat</h3><ul class="examples">${exHtml}</ul></section>` : ""}
  ${colHtml ? `<section class="block"><h3>Kolokasi</h3><ul class="cols">${colHtml}</ul></section>` : ""}
  ${tipHtml}
  ${noteHtml}
</article>`;
}

function buildHtml(name, cardsHtml, stats) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tinjau Terjemahan &mdash; ${escapeHtml(name)}</title>
<style>
  :root {
    --bg: #f6f7f9;
    --surface: #ffffff;
    --surface-2: #f0f2f5;
    --text: #161a20;
    --muted: #5a6370;
    --border: #dfe3e8;
    --accent: #1e5bb8;
    --flag-bg: #fff3cd;
    --flag-border: #e6a817;
    --flag-text: #6b4500;
    --note-bg: #eef4ff;
    --note-border: #8ab4f8;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #101318;
      --surface: #181d24;
      --surface-2: #222833;
      --text: #e9edf3;
      --muted: #9aa4b2;
      --border: #2c3442;
      --accent: #7ab0ff;
      --flag-bg: #3a2d0b;
      --flag-border: #b88314;
      --flag-text: #ffd97d;
      --note-bg: #18263d;
      --note-border: #3d6cb9;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.5;
  }
  .wrap {
    max-width: 1120px;
    margin: 0 auto;
    padding: 16px;
  }
  .topbar {
    position: sticky;
    top: 0;
    z-index: 10;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
    padding: 12px 16px;
  }
  .topbar-inner {
    max-width: 1120px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .header-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  h1 {
    margin: 0;
    font-size: 1.25rem;
  }
  .summary {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  input[type="search"], select {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 12px;
    font-size: 0.95rem;
  }
  input[type="search"] {
    flex: 1 1 220px;
    min-width: 0;
  }
  .check-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.92rem;
    cursor: pointer;
    user-select: none;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 7px 12px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 16px;
    margin-top: 16px;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .card.is-flagged {
    border-color: var(--flag-border);
  }
  .card-head {
    display: flex;
    gap: 12px;
    align-items: flex-start;
  }
  .thumb {
    width: 64px;
    height: 64px;
    border-radius: 8px;
    object-fit: cover;
    flex-shrink: 0;
    background: var(--surface-2);
  }
  .head-text {
    min-width: 0;
    flex: 1;
  }
  .title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .card h2 {
    margin: 0;
    font-size: 1.2rem;
    overflow-wrap: anywhere;
  }
  .ipa {
    color: var(--muted);
    font-size: 0.85rem;
    margin-top: 2px;
  }
  .badge {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--text);
  }
  .badge.cefr {
    background: var(--accent);
    color: #fff;
  }
  .flag-badge {
    background: var(--flag-bg);
    border: 1px solid var(--flag-border);
    color: var(--flag-text);
    border-radius: 8px;
    padding: 8px 10px;
    font-size: 0.88rem;
  }
  .block h3 {
    margin: 0 0 6px;
    font-size: 0.78rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .block p {
    margin: 0;
    font-size: 0.92rem;
  }
  .senses, .examples, .cols {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 0.92rem;
  }
  .pos {
    font-weight: 600;
    color: var(--accent);
  }
  .en-def, .ex-en {
    color: var(--muted);
    font-size: 0.86rem;
  }
  .col-en {
    font-weight: 600;
  }
  .col-sep {
    color: var(--muted);
  }
  .note-box {
    background: var(--note-bg);
    border-left: 3px solid var(--note-border);
    padding: 8px 10px;
    border-radius: 6px;
  }
  .empty {
    text-align: center;
    padding: 40px 16px;
    color: var(--muted);
    display: none;
  }
  @media (max-width: 480px) {
    .grid { grid-template-columns: 1fr; }
    .wrap { padding: 12px; }
  }
</style>
</head>
<body>
<div class="topbar">
  <div class="topbar-inner">
    <div class="header-row">
      <h1>Tinjau Terjemahan: ${escapeHtml(name)}</h1>
      <div class="summary" id="count-summary">Menampilkan ${stats.total} dari ${stats.total} kata (${stats.flagged} ditandai)</div>
    </div>
    <div class="controls">
      <input type="search" id="filter-text" placeholder="Cari kata, arti, contoh, tips..." aria-label="Cari kata atau terjemahan">
      <select id="filter-cefr" aria-label="Filter tingkat CEFR">
        <option value="">Semua tingkat CEFR</option>
        <option value="A1">A1</option>
        <option value="A2">A2</option>
        <option value="B1">B1</option>
        <option value="B2">B2</option>
        <option value="C1">C1</option>
        <option value="C2">C2</option>
      </select>
      <label class="check-label">
        <input type="checkbox" id="filter-flagged">
        Hanya kata ditandai (${stats.flagged})
      </label>
    </div>
  </div>
</div>
<main class="wrap">
  <div class="grid" id="card-grid">
    ${cardsHtml}
  </div>
  <div class="empty" id="empty-state">Tidak ada kata yang cocok dengan filter.</div>
</main>
<script>
(function () {
  var textInput = document.getElementById("filter-text");
  var cefrSelect = document.getElementById("filter-cefr");
  var flagCheck = document.getElementById("filter-flagged");
  var summary = document.getElementById("count-summary");
  var emptyState = document.getElementById("empty-state");
  var cards = Array.prototype.slice.call(document.querySelectorAll(".card"));
  var total = cards.length;
  var totalFlagged = ${stats.flagged};

  function applyFilter() {
    var q = textInput.value.trim().toLowerCase();
    var cefr = cefrSelect.value;
    var onlyFlagged = flagCheck.checked;
    var shown = 0;

    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var ok = true;
      if (cefr && c.getAttribute("data-cefr") !== cefr) ok = false;
      if (ok && onlyFlagged && c.getAttribute("data-flagged") !== "1") ok = false;
      if (ok && q && c.getAttribute("data-search").indexOf(q) === -1) ok = false;
      c.style.display = ok ? "" : "none";
      if (ok) shown++;
    }

    summary.textContent = "Menampilkan " + shown + " dari " + total + " kata (" + totalFlagged + " ditandai)";
    emptyState.style.display = shown === 0 ? "block" : "none";
  }

  textInput.addEventListener("input", applyFilter);
  cefrSelect.addEventListener("change", applyFilter);
  flagCheck.addEventListener("change", applyFilter);
})();
</script>
</body>
</html>
`;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { byId } = loadOriginalDataset(opts.rootDir);
  const translations = loadTranslations(opts.rootDir);
  const ids = readIds(opts);
  const mediaRoot = opts.mediaRoot ?? path.join(opts.rootDir, "public/atlas");

  const cards = [];
  let flagged = 0;
  for (const id of ids) {
    const found = byId.get(id);
    if (!found) {
      throw new Error(`Unknown word id: "${id}"`);
    }
    const tr = translations.get(id) ?? null;
    if (tr?.flag) flagged++;
    const thumbUri = loadThumbDataUri(mediaRoot, id);
    cards.push(renderCard(found.entry, tr, thumbUri));
  }

  const outDir = path.join(opts.rootDir, "output");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `tinjau-${opts.name}.html`);
  fs.writeFileSync(outPath, buildHtml(opts.name, cards.join("\n"), { total: cards.length, flagged }), "utf8");
  console.log(`Halaman tinjau ditulis: ${outPath} (${cards.length} kata, ${flagged} ditandai)`);
}

main();
