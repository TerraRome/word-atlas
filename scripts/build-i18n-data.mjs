#!/usr/bin/env node
/** Build public/atlas/i18n/id/ from data/translations/id/ and the original atlas dataset. */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildI18nData } from "./i18n-data-lib.mjs";

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
let rootDir = defaultRoot;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--root" && args[i + 1]) {
    rootDir = path.resolve(args[++i]);
  } else if (!args[i].startsWith("-")) {
    rootDir = path.resolve(args[i]);
  }
}

const result = buildI18nData(rootDir);
console.log(JSON.stringify(result, null, 2));
