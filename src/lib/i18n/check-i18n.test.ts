import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { checkI18n } from "../../../scripts/check-i18n.mjs";

const tempDirs: string[] = [];

function makeFixture(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-check-i18n-"));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("scripts/check-i18n.mjs", () => {
  it("passes when all keys exist, placeholders match, and no raw Chinese text remains", () => {
    const dir = makeFixture({
      "src/lib/i18n/shared.ts": `export const shared = {\n  "共 {n} 词": "Total {n} kata",\n  "开始": "Mulai",\n};\n`,
      "src/App.tsx": `export function App(t: (k: string, p?: Record<string, unknown>) => string) {\n  const langLabel = "中文";\n  return <div>{t("共 {n} 词", { n: 5 })}{t("开始")}{langLabel}</div>;\n}\n`,
    });

    const res = checkI18n(dir);
    assert.equal(res.ok, true, res.findings.join("\n"));
    assert.deepEqual(res.findings, []);
    assert.equal(res.fileCount, 1);
    assert.equal(res.keyCount, 2);
  });

  it("detects a missing dictionary key in t()", () => {
    const dir = makeFixture({
      "src/lib/i18n/shared.ts": `export const shared = {\n  "开始": "Mulai",\n};\n`,
      "src/App.tsx": `export function App(t: (k: string) => string) {\n  return <button>{t("不存在的词")}</button>;\n}\n`,
    });

    const res = checkI18n(dir);
    assert.equal(res.ok, false);
    assert.ok(
      res.findings.some((f) => f.includes("[missing-key]") && f.includes("不存在的词")),
      `expected [missing-key], got: ${res.findings.join("\n")}`,
    );
  });

  it("detects mismatched {param} placeholders in dictionary entries", () => {
    const dir = makeFixture({
      "src/lib/i18n/shared.ts": `export const shared = {\n  "共 {n} 词": "Total {count} kata",\n};\n`,
      "src/App.tsx": `export function App(t: (k: string, p?: Record<string, unknown>) => string) {\n  return <span>{t("共 {n} 词", { n: 3 })}</span>;\n}\n`,
    });

    const res = checkI18n(dir);
    assert.equal(res.ok, false);
    assert.ok(
      res.findings.some((f) => f.includes("[placeholder-mismatch]") && f.includes("共 {n} 词")),
      `expected [placeholder-mismatch], got: ${res.findings.join("\n")}`,
    );
  });

  it("detects raw Chinese text outside t() in strings and JSX", () => {
    const dir = makeFixture({
      "src/lib/i18n/shared.ts": `export const shared = {\n  "开始": "Mulai",\n};\n`,
      "src/App.tsx": `export function App() {\n  const title = "标题未翻译";\n  return <p title={title}>正文未翻译</p>;\n}\n`,
    });

    const res = checkI18n(dir);
    assert.equal(res.ok, false);
    assert.ok(
      res.findings.some((f) => f.includes("[untranslated]") && f.includes("标题未翻译")),
      `expected [untranslated] for string literal, got: ${res.findings.join("\n")}`,
    );
    assert.ok(
      res.findings.some((f) => f.includes("[untranslated]") && f.includes("正文未翻译")),
      `expected [untranslated] for JSX text, got: ${res.findings.join("\n")}`,
    );
  });
});
