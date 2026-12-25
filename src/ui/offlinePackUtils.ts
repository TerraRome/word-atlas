import type { Accent, Atlas, WordRef } from "../atlas/types";
import type { Lang } from "../lib/i18n";

export const DATA_CACHE = "atlas-v3-data";
export const MEDIA_CACHE = "atlas-v3-media";

/** Average base chunk (~90 KB), translation index (~880 KB), translation chunk (~40 KB), and audio (~14 KB). */
const EST_CHUNK_KB = 90;
const EST_I18N_INDEX_KB = 880;
const EST_I18N_CHUNK_KB = 40;
const EST_AUDIO_KB = 14;

export interface CachedPackInfo {
  accent: Accent;
  lang?: Lang;
  at: number;
  cached: number;
  total: number;
}

export interface PackTask {
  url: string;
  kind: "data" | "media";
}

export function packStorageKey(atlasId: string, lang: Lang, level: string): string {
  return `${atlasId}:${lang}:${level}`;
}

export function getCachedPack(
  packs: Record<string, CachedPackInfo>,
  atlasId: string,
  lang: Lang,
  level: string,
): CachedPackInfo | undefined {
  const record = packs[packStorageKey(atlasId, lang, level)];
  if (!record || record.lang !== lang) return undefined;
  return record;
}

export function clearAtlasPacks(
  packs: Record<string, CachedPackInfo>,
  atlasId: string,
): Record<string, CachedPackInfo> {
  const prefix = `${atlasId}:`;
  const next: Record<string, CachedPackInfo> = {};
  for (const [k, v] of Object.entries(packs)) {
    if (!k.startsWith(prefix)) next[k] = v;
  }
  return next;
}

export function isOfflineCacheKey(cacheKey: string): boolean {
  return /^atlas-.*-(media|data)$/.test(cacheKey);
}

export function isJsonContentType(contentType: string | null): boolean {
  const ct = (contentType || "").toLowerCase();
  return ct.includes("json") && !ct.includes("html");
}

export function estimatePackMb(opts: {
  kind: Atlas["kind"];
  lang: Lang;
  chunkCount: number;
  audioCount: number;
}): number {
  let approxKb = opts.audioCount * EST_AUDIO_KB;
  if (opts.kind === "open" && opts.chunkCount > 0) {
    approxKb += opts.chunkCount * EST_CHUNK_KB;
    if (opts.lang !== "zh") {
      approxKb += EST_I18N_INDEX_KB + opts.chunkCount * EST_I18N_CHUNK_KB;
    }
  }
  return Math.max(0.1, approxKb / 1024);
}

export function buildPackTasks(opts: {
  atlas: Pick<Atlas, "kind" | "audio">;
  chunks: number[];
  words: WordRef[];
  accent: Accent;
  lang: Lang;
  atlasBase: string;
}): PackTask[] {
  const tasks: PackTask[] = [];
  if (opts.atlas.kind === "open") {
    tasks.push({ url: `${opts.atlasBase}/index.json`, kind: "data" });
    for (const chunk of opts.chunks) {
      tasks.push({ url: `${opts.atlasBase}/entries/${chunk}.json`, kind: "data" });
    }
    if (opts.lang !== "zh") {
      tasks.push({ url: `${opts.atlasBase}/i18n/${opts.lang}/index.json`, kind: "data" });
      for (const chunk of opts.chunks) {
        tasks.push({ url: `${opts.atlasBase}/i18n/${opts.lang}/entries/${chunk}.json`, kind: "data" });
      }
    }
  }
  for (const w of opts.words) {
    const audioUrl = opts.atlas.audio(w, opts.accent);
    if (audioUrl) tasks.push({ url: audioUrl, kind: "media" });
  }
  return tasks;
}
