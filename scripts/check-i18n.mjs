import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const I18N_DIR = path.join(SRC_DIR, "lib", "i18n");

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

const AREAS = {
  shared: [
    "src/App.tsx",
    "src/ui/Logo.tsx",
    "src/ui/Sheet.tsx",
    "src/ui/Ambience.tsx",
    "src/ui/Palette.tsx",
    "src/ui/Speak.tsx",
    "src/ui/WordLookup.tsx",
    "src/ui/Toast.tsx",
    "src/ui/Illustration.tsx",
    "src/ui/Ring.tsx",
    "src/lib/sound.ts",
    "src/atlas/data.ts",
    "src/store/store.ts",
  ],
  me: ["src/pages/Me.tsx", "src/ui/Heatmap.tsx"],
  study: ["src/pages/Today.tsx", "src/pages/Learn.tsx", "src/pages/Practice.tsx"],
  browse: ["src/pages/Atlas.tsx", "src/pages/About.tsx", "src/ui/EntryView.tsx", "src/ui/OfflinePacks.tsx"],
  intro: [
    "src/pages/Onboarding.tsx",
    "src/ui/PlacementModal.tsx",
    "src/ui/Splash.tsx",
    "src/galaxy/Galaxy.tsx",
    "src/galaxy/share.ts",
    "src/ui/share.ts",
    "src/ui/sharePlacement.ts",
    "src/ui/shareSession.ts",
    "src/lib/placement.ts",
  ],
};

function parseFile(filePath) {
  const sourceText = fs.readFileSync(filePath, "utf8");
  const kind = filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, kind);
}

function loadDictionaries() {
  const keys = new Set();
  const seenIn = new Map();
  const findings = [];
  const dictFiles = ["shared.ts", "me.ts", "study.ts", "browse.ts", "intro.ts"];
  for (const name of dictFiles) {
    const filePath = path.join(I18N_DIR, name);
    if (!fs.existsSync(filePath)) continue;
    const sf = parseFile(filePath);
    const rel = path.relative(ROOT, filePath).replace(/\\/g, "/");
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

function walkSrcFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === I18N_DIR) continue;
      walkSrcFiles(full, out);
    } else if (entry.isFile()) {
      if (!/\.(ts|tsx)$/.test(entry.name)) continue;
      if (/\.test\.(ts|tsx)$/.test(entry.name)) continue;
      out.push(full);
    }
  }
  return out;
}

function checkFile(filePath, dictKeys) {
  const sf = parseFile(filePath);
  const rel = path.relative(ROOT, filePath).replace(/\\/g, "/");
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

function main() {
  const args = process.argv.slice(2);
  let files = [];
  let scope = "all";

  if (args.length > 0) {
    for (const arg of args) {
      if (!Object.prototype.hasOwnProperty.call(AREAS, arg)) {
        console.error(`Unknown area "${arg}". Available areas: ${Object.keys(AREAS).join(", ")}`);
        process.exit(1);
      }
      for (const rel of AREAS[arg]) {
        files.push(path.join(ROOT, rel));
      }
    }
    scope = args.join(", ");
  } else {
    files = walkSrcFiles(SRC_DIR);
  }

  const { keys: dictKeys, findings } = loadDictionaries();
  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    findings.push(...checkFile(f, dictKeys));
  }

  if (findings.length > 0) {
    for (const line of findings) console.error(line);
    console.error(`\ncheck:i18n failed (${scope}): ${findings.length} finding(s) across ${files.length} file(s).`);
    process.exit(1);
  }

  console.log(`check:i18n OK (${scope}): ${files.length} file(s) checked, ${dictKeys.size} dictionary key(s).`);
}

main();
