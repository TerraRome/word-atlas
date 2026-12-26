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
const RUNNER = path.join(REPO_ROOT, "scripts/translate-id.mjs");

const tempDirs: string[] = [];

function makeWorkDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-translate-test-"));
  tempDirs.push(dir);

  const entries = [
    {
      id: "alpha",
      w: "alpha",
      uk: "/ˈælfə/",
      us: "/ˈælfə/",
      senses: [{ pos: "n.", zh: "阿尔法", en: "The first letter of the Greek alphabet." }],
      ex: [{ en: "Alpha is the first letter.", zh: "阿尔法是第一个字母。" }],
      col: ["alpha version｜阿尔法版本"],
      fam: [],
      syn: [],
      ant: [],
      tip: "常用于表示第一或初始版本。",
      cefr: "B1",
      topic: "science",
      note: "",
      m: 31,
    },
    {
      id: "beta",
      w: "beta",
      uk: "/ˈbiːtə/",
      us: "/ˈbeɪtə/",
      senses: [{ pos: "n.", zh: "贝塔", en: "The second letter of the Greek alphabet." }],
      ex: [{ en: "The app is in beta.", zh: "应用处于测试版。" }],
      col: ["beta test｜测试版测试"],
      fam: [],
      syn: [],
      ant: [],
      tip: "软件测试常用beta。",
      cefr: "B2",
      topic: "science",
      note: "",
      m: 31,
    },
    {
      id: "gamma",
      w: "gamma",
      uk: "/ˈɡæmə/",
      us: "/ˈɡæmə/",
      senses: [{ pos: "n.", zh: "伽马", en: "The third letter of the Greek alphabet." }],
      ex: [{ en: "Gamma rays are strong.", zh: "伽马射线很强。" }],
      col: ["gamma ray｜伽马射线"],
      fam: [],
      syn: [],
      ant: [],
      tip: "物理学常见词。",
      cefr: "C1",
      topic: "science",
      note: "仅用于专业语境。",
      m: 31,
    },
    {
      id: "delta",
      w: "delta",
      uk: "/ˈdeltə/",
      us: "/ˈdeltə/",
      senses: [{ pos: "n.", zh: "三角洲", en: "A triangular area of land where a river splits." }],
      ex: [{ en: "The river forms a wide delta.", zh: "河流形成了宽阔的三角洲。" }],
      col: ["river delta｜河口三角洲"],
      fam: [],
      syn: [],
      ant: [],
      tip: "也指变化量。",
      cefr: "C2",
      topic: "nature",
      note: "",
      m: 31,
    },
  ];

  const index = {
    id: "word-atlas-open",
    name: "Word Atlas",
    count: entries.length,
    examples: entries.length,
    illustrated: entries.length,
    chunk: 100,
    topics: [
      ["science", "科学"],
      ["nature", "自然"],
    ],
    cefr: ["B1", "B2", "C1", "C2"],
    words: entries.map((e, i) => [e.id, e.w, `n. ${e.senses[0].zh}`, e.uk, i % 2, i, 31, ""]),
  };

  fs.mkdirSync(path.join(dir, "public/atlas/entries"), { recursive: true });
  fs.mkdirSync(path.join(dir, "docs"), { recursive: true });
  fs.writeFileSync(path.join(dir, "public/atlas/index.json"), JSON.stringify(index));
  fs.writeFileSync(path.join(dir, "public/atlas/entries/0.json"), JSON.stringify(entries));
  fs.writeFileSync(path.join(dir, "docs/translation-id.md"), "# Panduan\nGunakan bahasa baku.\n");

  return { dir, entries };
}

function writeFakeAgy(dir: string, code: string) {
  const scriptPath = path.join(dir, "fake-agy.mjs");
  fs.writeFileSync(scriptPath, code, "utf8");
  return scriptPath;
}

function runRunner(dir: string, fakeAgy: string, extraArgs: string[]) {
  return spawnSync(
    process.execPath,
    [RUNNER, "--root", dir, "--agy-script", fakeAgy, ...extraArgs],
    { encoding: "utf8", timeout: 30000 },
  );
}

afterEach(() => {
  while (tempDirs.length) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("scripts/translate-id.mjs", () => {
  it("resumes by skipping valid non-stale words and saves atomically in original word order", () => {
    const { dir, entries } = makeWorkDir();
    // Pre-populate alpha as valid and non-stale
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "data/translations/id/0.json"),
      JSON.stringify(
        {
          alpha: {
            src: fingerprint(entries[0]),
            senses: ["alfa"],
            ex: ["Alfa adalah huruf pertama."],
            col: ["versi alfa"],
            tip: "Dipakai untuk versi awal.",
          },
        },
        null,
        2,
      ) + "\n",
    );

    const callsLog = path.join(dir, "calls.txt");
    const fakeAgy = writeFakeAgy(
      dir,
      `
      import fs from "node:fs";
      const raw = fs.readFileSync(0, "utf8").trim();
      const msg = JSON.parse(raw);
      const content = msg.message.content;
      fs.appendFileSync(${JSON.stringify(callsLog)}, content + "\\n===END===\\n");
      const out = {};
      if (content.includes('"id": "beta"')) {
        out.beta = {
          senses: ["beta; versi uji"],
          ex: ["Aplikasi ini masih dalam tahap beta."],
          col: ["uji beta"],
          tip: "beta sering dipakai untuk tahap pengujian perangkat lunak.",
        };
      }
      if (content.includes('"id": "delta"')) {
        out.delta = {
          senses: ["delta"],
          ex: ["Sungai itu membentuk delta yang luas."],
          col: ["delta sungai"],
          tip: "delta juga dipakai untuk menyatakan selisih.",
        };
      }
      console.log(JSON.stringify({
        event: "result",
        result: {
          status: "SUCCESS",
          response: JSON.stringify(out),
          duration_seconds: 1.5,
          usage: { input_tokens: 100, output_tokens: 40, thinking_tokens: 10, total_tokens: 150 },
        },
      }));
      `,
    );

    // Pass ids out of original order; alpha should be skipped, beta & delta translated with concurrency 2
    const res = runRunner(dir, fakeAgy, [
      "--ids",
      "delta,alpha,beta",
      "--batch-size",
      "1",
      "--concurrency",
      "2",
    ]);
    assert.equal(res.status, 0, res.stderr + res.stdout);

    const calls = fs.readFileSync(callsLog, "utf8");
    assert.ok(!calls.includes('"id": "alpha"'), "valid non-stale word should be skipped");

    const savedText = fs.readFileSync(path.join(dir, "data/translations/id/0.json"), "utf8");
    const saved = JSON.parse(savedText);
    assert.deepEqual(Object.keys(saved), ["alpha", "beta", "delta"]);
    assert.equal(saved.beta.src, fingerprint(entries[1]));
    assert.equal(saved.delta.src, fingerprint(entries[3]));
    assert.ok(savedText.includes('\n  "alpha": {'), "2-space JSON formatting");

    // No temp files left behind
    const files = fs.readdirSync(path.join(dir, "data/translations/id"));
    assert.deepEqual(files, ["0.json"]);

    // JSONL log written
    const logLines = fs
      .readFileSync(path.join(dir, "output/translate-id.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    assert.equal(logLines.length, 2);
    assert.ok(res.stdout.toLowerCase().includes("perkiraan") || res.stdout.toLowerCase().includes("estimate"));
  });

  it("retries invalid or missing words up to 2 times with error messages, and leaves permanently invalid words out", () => {
    const { dir, entries } = makeWorkDir();
    const stateFile = path.join(dir, "attempt.json");
    const promptsFile = path.join(dir, "prompts.log");

    const fakeAgy = writeFakeAgy(
      dir,
      `
      import fs from "node:fs";
      const raw = fs.readFileSync(0, "utf8").trim();
      const content = JSON.parse(raw).message.content;
      let count = 0;
      if (fs.existsSync(${JSON.stringify(stateFile)})) {
        count = JSON.parse(fs.readFileSync(${JSON.stringify(stateFile)}, "utf8")).count;
      }
      count++;
      fs.writeFileSync(${JSON.stringify(stateFile)}, JSON.stringify({ count }));
      fs.appendFileSync(${JSON.stringify(promptsFile)}, "CALL " + count + "\\n" + content + "\\n===\\n");

      const out = {};
      if (count === 1) {
        // alpha valid, beta has Chinese text (invalid), gamma missing
        out.alpha = {
          senses: ["alfa"],
          ex: ["Alfa adalah huruf pertama."],
          col: ["versi alfa"],
          tip: "Dipakai untuk versi awal.",
        };
        out.beta = {
          senses: ["贝塔"],
          ex: ["Aplikasi ini dalam tahap beta."],
          col: ["uji beta"],
          tip: "Tahap uji.",
        };
      } else if (count === 2) {
        // beta fixed on retry 1; gamma still invalid (missing required note)
        out.beta = {
          senses: ["beta"],
          ex: ["Aplikasi ini dalam tahap beta."],
          col: ["uji beta"],
          tip: "Tahap uji perangkat lunak.",
        };
        out.gamma = {
          senses: ["gama"],
          ex: ["Sinar gama sangat kuat."],
          col: ["sinar gama"],
          tip: "Istilah fisika.",
        };
      } else {
        // gamma still missing required note on final retry
        out.gamma = {
          senses: ["gama"],
          ex: ["Sinar gama sangat kuat."],
          col: ["sinar gama"],
          tip: "Istilah fisika.",
        };
      }

      console.log(JSON.stringify({
        event: "result",
        result: {
          status: "SUCCESS",
          response: JSON.stringify(out),
          duration_seconds: 1.0,
          usage: { input_tokens: 50, output_tokens: 20, thinking_tokens: 5, total_tokens: 75 },
        },
      }));
      `,
    );

    const res = runRunner(dir, fakeAgy, ["--ids", "alpha,beta,gamma", "--batch-size", "3", "--concurrency", "1"]);
    assert.equal(res.status, 0, res.stderr + res.stdout);

    const prompts = fs.readFileSync(promptsFile, "utf8");
    assert.ok(prompts.includes("chinese-text"), "retry prompt must include previous error message");
    assert.ok(prompts.includes("note is required"), "retry prompt must include missing note error");

    const saved = JSON.parse(fs.readFileSync(path.join(dir, "data/translations/id/0.json"), "utf8"));
    assert.deepEqual(Object.keys(saved), ["alpha", "beta"]);
    assert.equal(saved.alpha.src, fingerprint(entries[0]));
    assert.equal(saved.beta.src, fingerprint(entries[1]));
    assert.equal(saved.gamma, undefined, "permanently invalid word must be left untranslated");

    const logLines = fs
      .readFileSync(path.join(dir, "output/translate-id.jsonl"), "utf8")
      .trim()
      .split("\n");
    assert.equal(logLines.length, 3, "initial call + 2 retries");
  });

  it("stops starting new batches on quota error, preserves saved work, and exits with code 2", () => {
    const { dir } = makeWorkDir();
    const stateFile = path.join(dir, "quota-count.json");

    const fakeAgy = writeFakeAgy(
      dir,
      `
      import fs from "node:fs";
      fs.readFileSync(0, "utf8");
      let count = 0;
      if (fs.existsSync(${JSON.stringify(stateFile)})) {
        count = JSON.parse(fs.readFileSync(${JSON.stringify(stateFile)}, "utf8")).count;
      }
      count++;
      fs.writeFileSync(${JSON.stringify(stateFile)}, JSON.stringify({ count }));

      if (count === 1) {
        console.log(JSON.stringify({
          event: "result",
          result: {
            status: "SUCCESS",
            response: JSON.stringify({
              alpha: {
                senses: ["alfa"],
                ex: ["Alfa adalah huruf pertama."],
                col: ["versi alfa"],
                tip: "Dipakai untuk versi awal.",
              },
            }),
            duration_seconds: 1.0,
            usage: { input_tokens: 50, output_tokens: 20, thinking_tokens: 0, total_tokens: 70 },
          },
        }));
      } else {
        console.log(JSON.stringify({
          event: "result",
          result: {
            status: "ERROR",
            response: "",
            error: "Quota exceeded: 429 Too Many Requests",
            duration_seconds: 0.2,
            usage: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, total_tokens: 0 },
          },
        }));
        process.exit(1);
      }
      `,
    );

    const res = runRunner(dir, fakeAgy, ["--next", "3", "--batch-size", "1", "--concurrency", "1"]);
    assert.equal(res.status, 2, "must exit 2 on quota error");
    assert.ok(res.stderr.includes("Quota exceeded"), "must print exact error");

    const saved = JSON.parse(fs.readFileSync(path.join(dir, "data/translations/id/0.json"), "utf8"));
    assert.deepEqual(Object.keys(saved), ["alpha"], "first batch must remain saved");

    const finalCount = JSON.parse(fs.readFileSync(stateFile, "utf8")).count;
    assert.equal(finalCount, 2, "must not start batch 3 after quota error on batch 2");
  });

  it("supports --ids-file and --redo to re-translate already valid words", () => {
    const { dir, entries } = makeWorkDir();
    fs.mkdirSync(path.join(dir, "data/translations/id"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "data/translations/id/0.json"),
      JSON.stringify(
        {
          alpha: {
            src: fingerprint(entries[0]),
            senses: ["alfa lama"],
            ex: ["Alfa lama."],
            col: ["versi alfa lama"],
            tip: "Tip lama.",
          },
        },
        null,
        2,
      ) + "\n",
    );
    const idsFile = path.join(dir, "pilot.txt");
    fs.writeFileSync(idsFile, "# comment\n\nalpha\n");

    const fakeAgy = writeFakeAgy(
      dir,
      `
      import fs from "node:fs";
      fs.readFileSync(0, "utf8");
      console.log(JSON.stringify({
        event: "result",
        result: {
          status: "SUCCESS",
          response: JSON.stringify({
            alpha: {
              senses: ["alfa baru"],
              ex: ["Alfa adalah huruf pertama."],
              col: ["versi alfa"],
              tip: "Tip baru.",
            },
          }),
          duration_seconds: 0.5,
          usage: { input_tokens: 40, output_tokens: 20, thinking_tokens: 0, total_tokens: 60 },
        },
      }));
      `,
    );

    const res = runRunner(dir, fakeAgy, ["--ids-file", idsFile, "--redo"]);
    assert.equal(res.status, 0, res.stderr + res.stdout);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, "data/translations/id/0.json"), "utf8"));
    assert.deepEqual(saved.alpha.senses, ["alfa baru"]);
  });
});
