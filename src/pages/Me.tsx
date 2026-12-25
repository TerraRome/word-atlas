import { Download, FileSpreadsheet, RotateCcw, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import { fmtNum, readStoredLang, t } from "../lib/i18n";
import { exportAnkiCsv } from "../store/anki";
import { applySpellSetting } from "../store/session";
import { isMastered } from "../store/srs";
import { clearKnown, dayKey, exportBackup, flush, importBackup, resetProgress, store, useStore, type Lang, type Settings } from "../store/store";
import { Heatmap } from "../ui/Heatmap";
import { OfflinePacks } from "../ui/OfflinePacks";
import { toast } from "../ui/Toast";
import "../styles/me-extras.css";
import { streakOf } from "./Today";

export function Me({ privateAvailable }: { privateAvailable: boolean }) {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const saveError = useStore((s) => s.saveError);
  const file = useRef<HTMLInputElement>(null);
  const [customDaily, setCustomDaily] = useState(() => String(settings.dailyNew));
  const [switchingLang, setSwitchingLang] = useState(false);
  useEffect(() => {
    setCustomDaily(String(settings.dailyNew));
  }, [settings.dailyNew]);

  const stats = useMemo(() => {
    const cards = Object.values(progress.cards);
    const days = Object.values(progress.days);
    const r = days.reduce((n, d) => n + d.r, 0);
    const c = days.reduce((n, d) => n + d.c, 0);
    const t = days.reduce((n, d) => n + d.t, 0);
    const now = Date.now();
    const forecast = Array.from({ length: 7 }, (_, i) => {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      end.setDate(end.getDate() + i);
      const start = new Date(end);
      start.setHours(0, 0, 0, 0);
      return cards.filter((x) => (i === 0 ? x.due <= end.getTime() : x.due >= start.getTime() && x.due <= end.getTime())).length;
    });
    void now;
    return { learned: cards.length, mastered: cards.filter(isMastered).length, reviews: r, accuracy: r ? Math.round((c / r) * 100) : 0, minutes: Math.round(t / 60), forecast };
  }, [progress]);

  const set = (patch: Partial<Settings>) => store.settings(patch);
  const changeLang = async (next: Lang) => {
    const prev = settings.lang;
    if (next === prev || switchingLang) return;
    setSwitchingLang(true);
    store.settings({ lang: next });
    const ok = await flush();
    if (!ok || readStoredLang() !== next) {
      store.settings({ lang: prev });
      setSwitchingLang(false);
      toast(t("保存语言设置失败，请检查浏览器存储空间。"), "warn");
      return;
    }
    window.location.reload();
  };
  const download = () => {
    const blob = new Blob([exportBackup()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `word-atlas-backup-${dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const downloadAnki = () => {
    const { csv, count } = exportAnkiCsv(atlas, progress);
    if (!count) return toast(t("还没有已学或收藏的词，先去学几个吧。"), "warn");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `word-atlas-anki-${dayKey()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(t("已导出 {n} 个词（Anki CSV）", { n: fmtNum(count) }), "ok");
  };
  const restore = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) return toast(t("文件太大，不像是学习备份。"), "warn");
    const existing = Object.keys(store.get().progress.cards).length;
    if (existing && !confirm(t("导入备份会覆盖当前 {n} 个词的学习记录，确定继续？", { n: fmtNum(existing) }))) return;
    const r = importBackup(await f.text());
    toast(r.ok ? t("已恢复 {n} 个词的记忆", { n: fmtNum(r.cards) }) : r.error, r.ok ? "ok" : "warn");
  };
  const maxF = Math.max(1, ...stats.forecast);

  return (
    <div className="page me">
      <header className="page-head">
        <p className="eyebrow">{t("我的")}</p>
        <h1 className="display">{t("你的星空")}</h1>
      </header>

      <dl className="stat-strip">
        <div>
          <dt>{t("连续学习")}</dt>
          <dd>
            {fmtNum(streakOf(progress.days))}
            <small>{t("天")}</small>
          </dd>
        </div>
        <div>
          <dt>{t("已点亮")}</dt>
          <dd>{fmtNum(stats.learned)}</dd>
        </div>
        <div>
          <dt>{t("长期记住")}</dt>
          <dd>{fmtNum(stats.mastered)}</dd>
        </div>
        <div>
          <dt>{t("首次正确率")}</dt>
          <dd>
            {stats.accuracy}
            <small>%</small>
          </dd>
        </div>
        <div>
          <dt>{t("学习时长")}</dt>
          <dd>
            {fmtNum(stats.minutes)}
            <small>{t("分钟")}</small>
          </dd>
        </div>
      </dl>

      <section className="panel starlight-panel">
        <Heatmap days={progress.days} />
      </section>

      <div className="me-grid">
        <section className="panel">
          <h3 className="eyebrow">{t("未来 7 天的复习量")}</h3>
          <ol className="forecast">
            {stats.forecast.map((n, i) => (
              <li key={i}>
                <span style={{ height: `${(n / maxF) * 100}%` }} />
                <b>{fmtNum(n)}</b>
                <small>{i === 0 ? t("今天") : i === 1 ? t("明天") : `+${i}`}</small>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel settings">
          <h3 className="eyebrow">{t("学习设置")}</h3>
          <Field label={t("语言")} hint={t("切换语言后将刷新页面，学习进度不受影响。")}>
            <div className="segmented" role="group" aria-label={t("界面语言")}>
              <button
                type="button"
                lang="id"
                className={settings.lang === "id" ? "is-on" : ""}
                aria-pressed={settings.lang === "id"}
                disabled={switchingLang}
                onClick={() => void changeLang("id")}
              >
                Bahasa Indonesia
              </button>
              <button
                type="button"
                lang="zh-CN"
                className={settings.lang === "zh" ? "is-on" : ""}
                aria-pressed={settings.lang === "zh"}
                disabled={switchingLang}
                onClick={() => void changeLang("zh")}
              >
                中文
              </button>
            </div>
          </Field>
          <Field label={t("每日新词")} hint={t("复习不设上限，算法只安排快要遗忘的词。")}>
            <div className="daily-new-control">
              <div className="segmented">
                {[5, 10, 15, 20, 30, 50].map((n) => (
                  <button key={n} className={settings.dailyNew === n ? "is-on" : ""} onClick={() => set({ dailyNew: n })}>
                    {n}
                  </button>
                ))}
              </div>
              <label className="daily-new-custom">
                <span>{t("自定义")}</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  inputMode="numeric"
                  aria-label={t("自定义每日新词数")}
                  value={customDaily}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCustomDaily(raw);
                    const n = parseInt(raw, 10);
                    if (Number.isFinite(n) && n >= 1 && n <= 100) set({ dailyNew: n });
                  }}
                  onBlur={() => {
                    const n = parseInt(customDaily, 10);
                    if (!Number.isFinite(n)) {
                      setCustomDaily(String(settings.dailyNew));
                    } else {
                      const clamped = Math.max(1, Math.min(100, Math.round(n)));
                      set({ dailyNew: clamped });
                      setCustomDaily(String(clamped));
                    }
                  }}
                />
              </label>
            </div>
          </Field>
          <Field label={t("从哪个难度开始")} hint={t("跳过已经熟悉的低级别词。")}>
            <div className="segmented">
              {atlas.cefr.map((l, i) => (
                <button key={l} className={settings.startLevel === i ? "is-on" : ""} onClick={() => set({ startLevel: i })}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t("目标记忆率")} hint={t("越高复习越频繁。90% 是大多数人的甜点。")}>
            <div className="segmented">
              {[0.85, 0.9, 0.95].map((n) => (
                <button key={n} className={settings.retention === n ? "is-on" : ""} onClick={() => set({ retention: n })}>
                  {Math.round(n * 100)}%
                </button>
              ))}
            </div>
          </Field>
          <Field label={t("发音")}>
            <div className="segmented">
              <button className={settings.accent === "uk" ? "is-on" : ""} onClick={() => set({ accent: "uk" })}>
                {t("英式")}
              </button>
              <button className={settings.accent === "us" ? "is-on" : ""} onClick={() => set({ accent: "us" })}>
                {t("美式")}
              </button>
            </div>
          </Field>
          <Field label={t("外观")}>
            <div className="segmented">
              {(
                [
                  ["system", t("跟随系统")],
                  ["light", t("浅色")],
                  ["dark", t("深色")],
                ] as const
              ).map(([k, l]) => (
                <button key={k} className={settings.theme === k ? "is-on" : ""} onClick={() => set({ theme: k })}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <Toggle label={t("自动播放发音")} on={settings.autoplay} set={(v) => set({ autoplay: v })} />
          <Toggle label={t("界面音效")} on={settings.sfx} set={(v) => set({ sfx: v })} />
          <Toggle label={t("开屏动画（每天一次）")} on={settings.splash} set={(v) => set({ splash: v })} />
          <Toggle
            label={t("复习时加入拼写题")}
            on={settings.spell}
            set={(v) => {
              set({ spell: v });
              if (!v) {
                const nextSettings = { ...store.get().settings, spell: false };
                store.progress((p) => applySpellSetting(atlas, p, nextSettings));
              }
            }}
          />
          {privateAvailable && (
            <Field label={t("词库")} hint={t("私人词库只在本机开发服务器中可用，不会被打包发布。")}>
              <div className="segmented">
                <button className={settings.dataset === "open" ? "is-on" : ""} onClick={() => set({ dataset: "open" })}>
                  {t("开放图鉴")}
                </button>
                <button className={settings.dataset === "private" ? "is-on" : ""} onClick={() => set({ dataset: "private" })}>
                  {t("私人 8000")}
                </button>
              </div>
            </Field>
          )}
        </section>

        <section className="panel">
          <h3 className="eyebrow">{t("数据与离线")}</h3>
          <p className="muted">{t("进度只存在这台设备的浏览器里：没有账号，没有服务器。换设备时，导出备份再导入即可。")}</p>
          {saveError && <p className="warn-text">{t("浏览器拒绝保存（可能是隐私模式或空间已满）。请尽快导出备份。")}</p>}
          <div className="data-actions">
            <button className="btn btn-ghost" onClick={download}>
              <Download size={18} /> {t("导出备份")}
            </button>
            <button className="btn btn-ghost" onClick={downloadAnki}>
              <FileSpreadsheet size={18} /> {t("导出 Anki CSV")}
            </button>
            <button className="btn btn-ghost" onClick={() => file.current?.click()}>
              <Upload size={18} /> {t("导入备份")}
            </button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0]).finally(() => (e.target.value = ""))} />
            <button
              className="btn btn-ghost btn-danger"
              onClick={() => {
                if (confirm(t("确定清空这个词库的全部学习记录？此操作无法撤销，建议先导出备份。"))) {
                  resetProgress();
                  toast(t("学习记录已清空"));
                }
              }}
            >
              <RotateCcw size={18} /> {t("清空记录")}
            </button>
          </div>
          {(progress.known?.length ?? 0) > 0 && (
            <div className="known-row">
              <span>{renderBoldCount(t("手动标熟：{n} 词"), fmtNum(progress.known!.length))}</span>
              <button
                type="button"
                className="btn btn-ghost known-row-btn"
                onClick={() => {
                  const count = progress.known?.length ?? 0;
                  if (confirm(t("确定将这 {n} 个手动标熟的词全部恢复为待学？", { n: fmtNum(count) }))) {
                    clearKnown();
                    toast(t("已全部恢复为待学"), "ok");
                  }
                }}
              >
                {t("全部恢复待学")}
              </button>
            </div>
          )}
          <OfflinePacks />
        </section>
      </div>
    </div>
  );
}

function renderBoldCount(template: string, count: string) {
  const idx = template.indexOf("{n}");
  if (idx === -1) return template;
  return (
    <>
      {template.slice(0, idx)}
      <b>{count}</b>
      {template.slice(idx + 3)}
    </>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <div>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="field toggle">
      <b>{label}</b>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}
