import { CheckCircle2, CloudDownload, HardDrive, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import { fmtNum, locale, t } from "../lib/i18n";
import { useStore } from "../store/store";
import {
  buildPackTasks,
  clearAtlasPacks,
  DATA_CACHE,
  estimatePackMb,
  getCachedPack,
  isJsonContentType,
  isOfflineCacheKey,
  MEDIA_CACHE,
  packStorageKey,
  type CachedPackInfo,
} from "./offlinePackUtils";
import { toast } from "./Toast";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const ATLAS_BASE = (import.meta.env.VITE_ATLAS_BASE_URL || `${BASE}/atlas`).replace(/\/$/, "");
const CHUNK_SIZE = 100;
const CONCURRENCY = 6;
const PACKS_KEY = "word-atlas:offline-packs";

interface ActiveDownload {
  level: string;
  done: number;
  total: number;
}

interface StorageInfo {
  usage: number;
  quota: number;
}

interface LevelGroup {
  level: string;
  index: number;
  words: WordRef[];
  chunks: number[];
  audioCount: number;
  approxMb: number;
}

function readPacks(): Record<string, CachedPackInfo> {
  try {
    const raw = localStorage.getItem(PACKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, CachedPackInfo>;
  } catch {
    return {};
  }
}

function writePacks(packs: Record<string, CachedPackInfo>) {
  try {
    localStorage.setItem(PACKS_KEY, JSON.stringify(packs));
  } catch {
    /* ignore storage quota errors */
  }
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const gb = 1024 ** 3;
  const mb = 1024 ** 2;
  const fmt = (v: number) =>
    v.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (bytes >= gb) return `${fmt(bytes / gb)} GB`;
  return `${fmt(bytes / mb)} MB`;
}

export function OfflinePacks() {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const lang = useStore((s) => s.settings.lang);
  const [packs, setPacks] = useState<Record<string, CachedPackInfo>>(() => readPacks());
  const [active, setActive] = useState<ActiveDownload | null>(null);
  const [clearing, setClearing] = useState(false);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const refreshStorage = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.storage?.estimate) return;
    try {
      const est = await navigator.storage.estimate();
      if (!mountedRef.current) return;
      if (typeof est.usage === "number" && typeof est.quota === "number") {
        setStorage({ usage: est.usage, quota: est.quota });
      }
    } catch {
      /* ignore estimate failures */
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refreshStorage();
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, [refreshStorage]);

  const groups = useMemo<LevelGroup[]>(() => {
    const buckets = new Map<number, WordRef[]>();
    for (const w of atlas.words) {
      const list = buckets.get(w.cefr);
      if (list) list.push(w);
      else buckets.set(w.cefr, [w]);
    }
    return atlas.cefr.map((level, index) => {
      const words = buckets.get(index) ?? [];
      const chunkSet = new Set<number>();
      let audioCount = 0;
      for (const w of words) {
        if (atlas.kind === "open") chunkSet.add(Math.floor(w.order / CHUNK_SIZE));
        if (atlas.audio(w, accent)) audioCount += 1;
      }
      const chunks = [...chunkSet].sort((a, b) => a - b);
      return {
        level,
        index,
        words,
        chunks,
        audioCount,
        approxMb: estimatePackMb({ kind: atlas.kind, lang, chunkCount: chunks.length, audioCount }),
      };
    });
  }, [atlas, accent, lang]);

  const cancelDownload = () => {
    abortRef.current?.abort();
  };

  const downloadLevel = async (group: LevelGroup) => {
    if (active || clearing) return;
    const tasks = buildPackTasks({
      atlas,
      chunks: group.chunks,
      words: group.words,
      accent,
      lang,
      atlasBase: ATLAS_BASE,
    });

    if (!tasks.length) {
      toast(t("{level} 当前没有可缓存的离线资源。", { level: group.level }), "warn");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    const total = tasks.length;

    setActive({ level: group.level, done: 0, total });

    let dataCache: Cache | null = null;
    let mediaCache: Cache | null = null;
    if ("caches" in window) {
      try {
        [dataCache, mediaCache] = await Promise.all([caches.open(DATA_CACHE), caches.open(MEDIA_CACHE)]);
      } catch {
        dataCache = null;
        mediaCache = null;
      }
    }

    let cursor = 0;
    let done = 0;
    let succeeded = 0;
    let failed = 0;
    let dataFailed = 0;
    let lastUiTick = 0;

    const worker = async () => {
      while (!signal.aborted) {
        const idx = cursor++;
        if (idx >= total) break;
        const task = tasks[idx];
        try {
          const absUrl = new URL(task.url, window.location.href).href;
          const req = new Request(absUrl, { method: "GET" });
          const cache = task.kind === "data" ? dataCache : mediaCache;
          const hit = cache ? await cache.match(req, { ignoreVary: true }).catch(() => undefined) : undefined;
          if (hit) {
            succeeded += 1;
          } else {
            const res = await fetch(absUrl, { signal });
            const validData = task.kind !== "data" || isJsonContentType(res.headers.get("content-type"));
            if (res.ok && res.status === 200 && validData) {
              succeeded += 1;
              if (cache) {
                try {
                  await cache.put(req, res.clone());
                } catch {
                  /* ignore quota errors */
                }
              }
            } else {
              failed += 1;
              if (task.kind === "data") dataFailed += 1;
            }
          }
        } catch (err) {
          if (signal.aborted || (err instanceof DOMException && err.name === "AbortError")) break;
          failed += 1;
          if (task.kind === "data") dataFailed += 1;
        }
        done += 1;
        const now = performance.now();
        if (mountedRef.current && (done === total || done % 4 === 0 || now - lastUiTick >= 70)) {
          lastUiTick = now;
          setActive((cur) => (cur && cur.level === group.level ? { ...cur, done } : cur));
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }

    if (!mountedRef.current) return;
    setActive(null);
    await refreshStorage();

    if (signal.aborted) {
      toast(t("已取消 {level} 离线包缓存", { level: group.level }));
      return;
    }

    if (succeeded === 0) {
      toast(t("{level} 离线包缓存失败，请检查网络连接。", { level: group.level }), "warn");
      return;
    }

    const accentLabel = accent === "uk" ? t("英式") : t("美式");
    if (dataFailed === 0 && (failed === 0 || succeeded / total >= 0.8)) {
      const key = packStorageKey(atlas.id, lang, group.level);
      const next: Record<string, CachedPackInfo> = {
        ...packs,
        [key]: { accent, lang, at: Date.now(), cached: succeeded, total },
      };
      writePacks(next);
      setPacks(next);
      toast(
        failed === 0
          ? t("{level} 离线包已缓存（{accent}，{count} 项）", {
              level: group.level,
              accent: accentLabel,
              count: fmtNum(succeeded),
            })
          : t("{level} 离线包缓存完成（{done}/{total} 项可用）", {
              level: group.level,
              done: fmtNum(succeeded),
              total: fmtNum(total),
            }),
        "ok",
      );
    } else {
      toast(
        t("{level} 部分资源未获取到（已缓存 {done}/{total} 项）", {
          level: group.level,
          done: fmtNum(succeeded),
          total: fmtNum(total),
        }),
        "warn",
      );
    }
  };

  const clearOfflineCache = async () => {
    if (active || clearing) return;
    if (!confirm(t("确定清理全部离线缓存（词条数据、翻译与媒体）？不会影响学习进度和备份。"))) return;
    setClearing(true);
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        const offlineKeys = keys.filter(isOfflineCacheKey);
        await Promise.all(offlineKeys.map((k) => caches.delete(k)));
      }
      const next = clearAtlasPacks(packs, atlas.id);
      writePacks(next);
      setPacks(next);
      await refreshStorage();
      toast(t("已清理离线缓存"), "ok");
    } catch {
      toast(t("清理离线缓存失败，请稍后重试。"), "warn");
    } finally {
      if (mountedRef.current) setClearing(false);
    }
  };

  const accentLabel = accent === "uk" ? t("英式") : t("美式");

  return (
    <div className="offline-packs">
      <div className="offline-head">
        <h4 className="eyebrow">{t("CEFR 离线词包")}</h4>
        <span className="offline-storage" title={t("浏览器本地离线存储估算")}>
          <HardDrive size={14} aria-hidden="true" />
          {storage
            ? t("已用 {used} / 可用 {quota}", {
                used: formatSize(storage.usage),
                quota: formatSize(storage.quota),
              })
            : t("浏览器未提供容量估算")}
        </span>
      </div>
      <p className="muted">
        {t("按难度预先缓存词条数据与当前发音（{accent}），断网或在飞行模式下也能正常学习和听音。", {
          accent: accentLabel,
        })}
      </p>

      <div className="offline-grid">
        {groups.map((g) => {
          const record = getCachedPack(packs, atlas.id, lang, g.level);
          const isBusy = active?.level === g.level;
          const isOtherBusy = Boolean(active && !isBusy);
          const pct = isBusy && active ? Math.min(100, Math.round((active.done / Math.max(1, active.total)) * 100)) : 0;
          const sameAccentCached = record && record.accent === accent;
          const sizeLabel =
            g.approxMb < 1
              ? "< 1"
              : g.approxMb.toLocaleString(locale(), {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                });

          return (
            <div key={g.level} className={`offline-card ${record ? "is-cached" : ""} ${isBusy ? "is-busy" : ""}`}>
              <div className="offline-card-top">
                <span className="offline-level">{g.level}</span>
                {record && (
                  <span className="offline-badge">
                    <CheckCircle2 size={12} aria-hidden="true" />
                    {t("已缓存 · {accent}", { accent: record.accent === "uk" ? t("英") : t("美") })}
                  </span>
                )}
              </div>
              <p className="offline-meta">
                {t("{count} 词 · 约 {size} MB", { count: fmtNum(g.words.length), size: sizeLabel })}
              </p>

              {isBusy && active ? (
                <div className="offline-progress">
                  <div
                    className="offline-progress-bar"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={active.total}
                    aria-valuenow={active.done}
                    aria-label={t("{level} 离线包缓存进度", { level: g.level })}
                  >
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  <div className="offline-progress-row">
                    <span>
                      {t("已缓存 {done} / {total}", {
                        done: fmtNum(active.done),
                        total: fmtNum(active.total),
                      })}
                    </span>
                    <button type="button" className="btn btn-ghost offline-cancel-btn" onClick={cancelDownload}>
                      <X size={13} aria-hidden="true" /> {t("取消")}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost offline-btn"
                  disabled={isOtherBusy || clearing || g.words.length === 0}
                  onClick={() => void downloadLevel(g)}
                >
                  <CloudDownload size={15} aria-hidden="true" />
                  {sameAccentCached
                    ? t("重新校验离线包")
                    : record
                      ? t("缓存{accent}离线包", { accent: accentLabel })
                      : t("缓存离线包")}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="offline-foot">
        <p className="muted">{t("若设备空间紧张，可随时清理已下载的离线缓存。")}</p>
        <button
          type="button"
          className="btn btn-ghost btn-danger"
          disabled={Boolean(active) || clearing}
          onClick={() => void clearOfflineCache()}
        >
          <Trash2 size={15} aria-hidden="true" /> {t("清理离线缓存")}
        </button>
      </div>
    </div>
  );
}
