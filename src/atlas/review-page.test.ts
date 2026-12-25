import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { fingerprint } from "../../scripts/i18n-data-lib.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const REVIEW_SCRIPT = path.join(REPO_ROOT, "scripts/review-page.mjs");

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("scripts/review-page.mjs", () => {
  it("generates self-contained escaped HTML with no Chinese text, filters, flag badge, and embedded thumbnail", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-review-test-"));
    tempDirs.push(dir);

    const entry = {
      id: "xss-word",
      w: "xss<script>alert(1)</script>",
      uk: "/eks/",
      us: "/eks/",
      senses: [
        { pos: "n.", zh: "中文含义", en: "A <bold> test & definition." },
      ],
      ex: [
        { en: 'Use "quotes" & <tags> safely.', zh: "中文例句" },
      ],
      col: ["safe col｜安全搭配"],
      fam: [],
      syn: [],
      ant: [],
      tip: "中文提示",
      cefr: "B2",
      topic: "technology",
      note: "中文说明",
      m: 31,
    };

    const index = {
      id: "word-atlas-open",
      name: "Word Atlas",
      count: 1,
      examples: 1,
      illustrated: 1,
      chunk: 100,
      topics: [["technology", "科技"]],
      cefr: ["B2"],
      words: [[entry.id, entry.w, "n. 中文含义", entry.uk, 0, 0, 31, ""]],
    };

    fs.mkdirSync(path.join(dir, "public/atlas/entries"), { recursive: true });
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.mkdirSync(path.join(dir, "media/thumb"), { recursive: true });

    fs.writeFileSync(path.join(dir, "public/atlas/index.json"), JSON.stringify(index));
    fs.writeFileSync(path.join(dir, "public/atlas/entries/0.json"), JSON.stringify([entry]));
    fs.writeFileSync(
      path.join(dir, "data/translations/id/0.json"),
      JSON.stringify(
        {
          "xss-word": {
            src: fingerprint(entry),
            senses: ["arti <aman> & baku"],
            ex: ['Pakai "kutip" & <tag> dengan aman.'],
            col: ["kolokasi aman"],
            tip: "Tips singkat tanpa karakter asing.",
            note: "Catatan <khusus>.",
            flag: "Perlu cek <alasan>",
          },
        },
        null,
        2,
      ),
    );
    // Fake webp bytes
    fs.writeFileSync(path.join(dir, "media/thumb/xss-word.webp"), Buffer.from("RIFFDATA"));

    const res = spawnSync(
      process.execPath,
      [
        REVIEW_SCRIPT,
        "--root",
        dir,
        "--ids",
        "xss-word",
        "--name",
        "uji",
        "--media-root",
        path.join(dir, "media"),
      ],
      { encoding: "utf8", timeout: 15000 },
    );

    assert.equal(res.status, 0, res.stderr + res.stdout);
    const outPath = path.join(dir, "output/tinjau-uji.html");
    assert.ok(fs.existsSync(outPath), "HTML output file must be created");

    const html = fs.readFileSync(outPath, "utf8");
    // No Chinese characters anywhere
    assert.equal(/[\u4e00-\u9fff]/.test(html), false, "HTML must contain no Chinese text");
    // Escaped HTML
    assert.ok(!html.includes("<script>alert(1)</script>"), "raw script tag must be escaped");
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(html.includes("arti &lt;aman&gt; &amp; baku"));
    assert.ok(html.includes("Perlu cek &lt;alasan&gt;"));
    // Embedded thumbnail data URI
    assert.ok(html.includes("data:image/webp;base64,UklGRkRBVEE="));
    // Self-contained: no external http(s) resource links
    assert.equal(/<(?:link|script|img)\b[^>]+https?:\/\//i.test(html), false);
    // Filters & dark mode
    assert.ok(html.includes("prefers-color-scheme: dark"));
    assert.ok(html.includes('id="filter-text"'));
    assert.ok(html.includes('id="filter-flagged"'));
    assert.ok(html.includes('id="filter-cefr"'));
  });
});
