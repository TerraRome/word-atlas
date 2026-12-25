#!/usr/bin/env node
/** Validate data/translations/id/ and generated public/atlas/i18n/id/ files. */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkTranslations } from "./i18n-data-lib.mjs";

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
let rootDir = defaultRoot;
let final = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--final") {
    final = true;
  } else if (args[i] === "--root" && args[i + 1]) {
    rootDir = path.resolve(args[++i]);
  } else if (!args[i].startsWith("-")) {
    rootDir = path.resolve(args[i]);
  }
}

const result = checkTranslations(rootDir, { final });
console.log(
  JSON.stringify(
    {
      total: result.total,
      translated: result.translated,
      untranslated: result.untranslated,
      flagged: result.flagged,
      errors: result.errors.length,
    },
    null,
    2,
  ),
);

if (result.flaggedWords.length > 0) {
  console.log("Flagged words:");
  for (const f of result.flaggedWords) console.log(`  - ${f.id}: ${f.flag}`);
}

if (!result.ok) {
  console.error(result.errors.slice(0, 50).join("\n"));
  if (result.errors.length > 50) {
    console.error(`... and ${result.errors.length - 50} more error(s)`);
  }
  process.exit(1);
}
