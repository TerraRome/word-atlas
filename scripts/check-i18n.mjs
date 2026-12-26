import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const HAN_RE = /[\u4e00-\u9fff]/;
const PLACEHOLDER_RE = /\{(\w+)\}/g;

function placeholdersOf(text) {
  const set = new Set();
  for (const m of text.matchAll(PLACEHOLDER_RE)) set.add(m[1]);
  return [...set].sort().join(",");
}

/** Explicit allow-list for legitimate Chinese text outside t(). */
const ALLOWED_LITERALS = new Set([
  "中文", // Language picker label (always shown in its own script)
]);

function parseFile(filePath) {
  const sourceText = fs.readFileSync(filePath, "utf8");
  const kind = filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, kind);
}

function loadDictionaries(rootDir, i18nDir) {
  const keys = new Set();
  const seenIn = new Map();
  const findings = [];
  const dictFiles = ["shared.ts", "me.ts", "study.ts", "browse.ts", "intro.ts"];
  for (const name of dictFiles) {
    const filePath = path.join(i18nDir, name);
    if (!fs.existsSync(filePath)) continue;
    const sf = parseFile(filePath);
    const rel = path.relative(rootDir, filePath).replace(/\\/g, "/");
    const loc = (node) => {
      const { line, character } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      return `${rel}:${line + 1}:${character + 1}`;
    };
    const visit = (node) => {
      if (ts.isPropertyAssignment(node)) {
        let key = null;
        if (ts.isStringLiteral(node.name) || ts.isNoSubstitutionTemplateLiteral(node.name)) {
          key = node.name.text;
        } else if (ts.isIdentifier(node.name)) {
          key = node.name.text;
        }
        const val =
          ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer)
            ? node.initializer.text
            : null;
        if (key !== null && val !== null && val.trim().length > 0) {
          if (seenIn.has(key)) {
            findings.push(`${loc(node)} [duplicate-key] "${key}" (already in ${seenIn.get(key)})`);
          } else {
            seenIn.set(key, name);
          }
          if (HAN_RE.test(val)) {
            findings.push(`${loc(node.initializer)} [zh-in-translation] "${key}" -> "${val}"`);
          }
          const keyPh = placeholdersOf(key);
          const valPh = placeholdersOf(val);
          if (keyPh !== valPh) {
            findings.push(`${loc(node.initializer)} [placeholder-mismatch] "${key}" ({${keyPh}}) vs "${val}" ({${valPh}})`);
          }
          keys.add(key);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { keys, findings };
}

function walkSrcFiles(dir, i18nDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === i18nDir) continue;
      walkSrcFiles(full, i18nDir, out);
    } else if (entry.isFile()) {
      if (!/\.(ts|tsx)$/.test(entry.name)) continue;
      if (/\.test\.(ts|tsx)$/.test(entry.name)) continue;
      out.push(full);
    }
  }
  return out;
}

function checkFile(filePath, dictKeys, rootDir) {
  const sf = parseFile(filePath);
  const rel = path.relative(rootDir, filePath).replace(/\\/g, "/");
  const findings = [];
  const handledNodes = new Set();

  const loc = (node) => {
    const { line, character } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    return `${rel}:${line + 1}:${character + 1}`;
  };

  const inspectKeyArg = (arg) => {
    if (!arg) return;
    if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
      handledNodes.add(arg);
      if (!dictKeys.has(arg.text)) {
        findings.push(`${loc(arg)} [missing-key] "${arg.text}"`);
      }
    }
  };

  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === "t" && node.arguments.length >= 1) {
        inspectKeyArg(node.arguments[0]);
      } else if (node.expression.text === "translate" && node.arguments.length >= 2) {
        inspectKeyArg(node.arguments[1]);
      }
    }

    if (
      !handledNodes.has(node) &&
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node) ||
        ts.isJsxText(node))
    ) {
      const text = node.text.trim();
      if (text && HAN_RE.test(text) && !ALLOWED_LITERALS.has(text)) {
        findings.push(`${loc(node)} [untranslated] "${text.replace(/\s+/g, " ")}"`);
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);
  return findings;
}

export function checkI18n(rootDir = process.cwd()) {
  const srcDir = path.join(rootDir, "src");
  const i18nDir = path.join(srcDir, "lib", "i18n");
  const files = walkSrcFiles(srcDir, i18nDir);
  const { keys: dictKeys, findings } = loadDictionaries(rootDir, i18nDir);
  for (const f of files) {
    findings.push(...checkFile(f, dictKeys, rootDir));
  }
  return {
    ok: findings.length === 0,
    findings,
    fileCount: files.length,
    keyCount: dictKeys.size,
  };
}

function main() {
  const { ok, findings, fileCount, keyCount } = checkI18n(process.cwd());
  if (!ok) {
    for (const line of findings) console.error(line);
    console.error(`\ncheck:i18n failed: ${findings.length} finding(s) across ${fileCount} file(s).`);
    process.exit(1);
  }
  console.log(`check:i18n OK: ${fileCount} file(s) checked, ${keyCount} dictionary key(s).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
