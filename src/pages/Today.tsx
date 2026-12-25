import { ArrowRight, Flame, Keyboard, RotateCcw, Sparkles } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { prefetch, useAtlas, useEntry } from "../atlas/context";
import { fmtNum, locale, t } from "../lib/i18n";
import { go, openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { formatGreeting, formatTodayDate, formatWeekdayNarrow } from "../lib/studyFormat";
import { hashSeed } from "../lib/text";
import { buildSession, masteredCount, todayPlan } from "../store/session";
import { isMastered } from "../store/srs";
import { dayKey, store, useStore } from "../store/store";
import { Highlight, Pronounce } from "../ui/EntryView";
import { Illustration } from "../ui/Illustration";
import { Ring } from "../ui/Ring";

const Galaxy = lazy(() => import("../galaxy/Galaxy").then((m) => ({ default: m.Galaxy })));
const PlacementModal = lazy(() => import("../ui/PlacementModal").then((m) => ({ default: m.PlacementModal })));

const BRAND = `${import.meta.env.BASE_URL}brand`;

function boldNum(template: string, n: number) {
  const [before, after = ""] = template.split("\0");
  return (
    <>
      {before}
      <b>{fmtNum(n)}</b>
      {after}
    </>
  );
}

export function streakOf(days: Record<string, { r: number }>) {
  let n = 0;
  const d = new Date();
  if (!(days[dayKey(d)]?.r > 0)) d.setDate(d.getDate() - 1);
  while (days[dayKey(d)]?.r > 0) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function Today({ paused = false }: { paused?: boolean }) {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setTick(Date.now());
    const id = window.setInterval(refresh, 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  const plan = useMemo(() => todayPlan(atlas, progress, settings, tick), [atlas, progress, settings, tick]);
  // Warm the first cards of today's journey so the session opens instantly.
  const firstIds = [...plan.due.slice(0, 4), ...plan.fresh.slice(0, 6)].join(",");
  useEffect(() => {
    const ids = firstIds.split(",").filter(Boolean);
    const t = window.setTimeout(() => void prefetch(atlas, ids), 800);
    return () => window.clearTimeout(t);
  }, [atlas, firstIds]);
  const now = new Date(tick);
  const today = progress.days[dayKey(now)];
  const streak = streakOf(progress.days);
  const active = progress.session && !progress.session.finished ? progress.session : null;
  const total = plan.due.length + plan.fresh.length;
  const goal = settings.dailyNew + Math.min(plan.due.length, 60);
  const doneToday = today?.r ?? 0;
  const [placementOpen, setPlacementOpen] = useState(false);
  const mistakeIds = useMemo(() => progress.mistakes.filter((id) => atlas.byId.has(id)), [atlas, progress.mistakes]);

  const start = (opts?: { reviewOnly?: boolean; newOnly?: boolean; extra?: number }) => {
    if (!active) {
      const s = buildSession(
        atlas,
        progress,
        opts?.extra ? { ...settings, dailyNew: (today?.n ?? 0) + opts.extra } : settings,
        { reviewOnly: opts?.reviewOnly, newOnly: opts?.newOnly },
      );
      if (!s.steps.length) return;
      store.progress((p) => ({ ...p, session: s }));
    }
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };

  const startMistakes = () => {
    if (active || !mistakeIds.length) return;
    const s = buildSession(atlas, progress, settings, { ids: mistakeIds.slice(0, 20) });
    if (!s.steps.length) return;
    store.progress((p) => ({ ...p, session: s }));
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };

  const loc = locale();
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const k = dayKey(d);
    return { k, label: formatWeekdayNarrow(d, loc), v: progress.days[k]?.r ?? 0, today: i === 6 };
  });

  const learned = Object.keys(progress.cards).length;
  const mastered = masteredCount(progress);
  const teaser = (active ? active.newIds : plan.fresh).slice(0, 5).map((id) => atlas.byId.get(id)!).filter(Boolean);

  return (
    <div className="page today">
      <header className="greet">
        <p className="eyebrow">{formatTodayDate(now, loc)}</p>
        <h1 className="display">{formatGreeting(now.getHours())}</h1>
      </header>

      <section className={`journey ${total === 0 && !active ? "is-clear" : ""}`}>
        <img className="journey-art" src={`${BRAND}/hero.webp`} alt="" fetchPriority="high" />
        <div className="journey-body">
          {active ? (
            <>
              <p className="eyebrow eyebrow-light">{t("旅程进行中")}</p>
              <h2>{boldNum(t("还剩 {n} 步", { n: "\0" }), active.steps.length - active.index)}</h2>
              <p className="journey-lede">{t("进度已保存，随时接着走。")}</p>
            </>
          ) : total > 0 ? (
            <>
              <p className="eyebrow eyebrow-light">{t("今日旅程")}</p>
              <h2>
                {plan.due.length > 0 && boldNum(t("复习 {n}", { n: "\0" }), plan.due.length)}
                {plan.due.length > 0 && plan.fresh.length > 0 && <i> · </i>}
                {plan.fresh.length > 0 && boldNum(t("新词 {n}", { n: "\0" }), plan.fresh.length)}
              </h2>
              <p className="journey-lede">{t("约 {n} 分钟。先温故，再知新。", { n: fmtNum(plan.minutes) })}</p>
            </>
          ) : (
            <>
              <p className="eyebrow eyebrow-light">{t("今日已完成")}</p>
              <h2>{t("今天的星，都亮了。")}</h2>
              <p className="journey-lede">{t("记忆需要一点留白。想多走一段，也可以。")}</p>
            </>
          )}
          {teaser.length > 0 && (
            <div className="teaser" aria-label={t("今天将遇见的新词")}>
              {teaser.map((w, i) => (
                <Illustration key={w.id} src={atlas.img(w, "thumb")} word={w.word} topic={w.topic} className={`teaser-${i}`} />
              ))}
              <span>{t("今天会遇见它们")}</span>
            </div>
          )}
          <div className="journey-actions">
            {active || total > 0 ? (
              <button className="btn btn-primary btn-xl" onClick={() => start()}>
                {active ? t("继续旅程") : t("开始今天的旅程")} <ArrowRight size={20} />
              </button>
            ) : (
              <button className="btn btn-primary btn-xl" onClick={() => start({ extra: 5 })}>
                {t("再认识 {n} 个新词", { n: fmtNum(5) })} <Sparkles size={18} />
              </button>
            )}
            {!active && plan.due.length > 0 && plan.fresh.length > 0 && (
              <>
                <button className="btn btn-glass" onClick={() => start({ reviewOnly: true })}>
                  {t("只复习")}
                </button>
                <button className="btn btn-glass" onClick={() => start({ newOnly: true })}>
                  {t("只学新词")}
                </button>
              </>
            )}
            {!active && mistakeIds.length > 0 && (
              <button className="btn btn-glass" onClick={startMistakes}>
                <RotateCcw size={16} /> {t("复习错词 ({n})", { n: fmtNum(mistakeIds.length) })}
              </button>
            )}
            {!active && total === 0 && (
              <button className="btn btn-glass" onClick={() => go({ page: "practice" })}>
                <Keyboard size={18} /> {t("打字练习")}
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="today-grid">
        <WordOfDay />

        <section className="panel streak-panel">
          <div className="panel-head">
            <h3 className="eyebrow">{t("这一周")}</h3>
            <span className={`streak ${streak ? "is-on" : ""}`}>
              <Flame size={16} /> {t("连续 {n} 天", { n: fmtNum(streak) })}
            </span>
          </div>
          <div className="streak-body">
            <Ring value={goal ? doneToday / goal : 0} size={112} stroke={8} tone="terra">
              <b>{fmtNum(doneToday)}</b>
              <small>{t("今日答题")}</small>
            </Ring>
            <ol className="week">
              {week.map((d) => (
                <li key={d.k} className={`${d.v ? "is-on" : ""} ${d.today ? "is-today" : ""}`} title={t("{date}：{n} 题", { date: d.k, n: fmtNum(d.v) })}>
                  <span style={{ "--h": Math.min(1, d.v / 40) } as React.CSSProperties} />
                  <small>{d.label}</small>
                </li>
              ))}
            </ol>
          </div>
          <dl className="mini-stats">
            <div>
              <dt>{t("已点亮")}</dt>
              <dd>{fmtNum(learned)}</dd>
            </div>
            <div>
              <dt>{t("已掌握")}</dt>
              <dd>{fmtNum(mastered)}</dd>
            </div>
            <div>
              <dt>{t("全部词汇")}</dt>
              <dd>{fmtNum(atlas.count)}</dd>
            </div>
          </dl>
        </section>

        <LevelPath onOpenPlacement={() => setPlacementOpen(true)} />
        <GalaxyPanel learned={learned} total={atlas.count} paused={paused} />
        <Topics />
      </div>
      {placementOpen && (
        <Suspense fallback={null}>
          <PlacementModal open={placementOpen} onClose={() => setPlacementOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}

function GalaxyPanel({ learned, total, paused }: { learned: number; total: number; paused: boolean }) {
  const today = useStore((s) => s.progress.days[dayKey()]);
  const ids = useStore((s) => s.progress.cards);
  const todayIds = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return Object.entries(ids)
      .filter(([, c]) => c.seen >= start.getTime())
      .map(([id]) => id);
  }, [ids]);
  void today;
  return (
    <section className="galaxy-panel" onClick={() => go({ page: "atlas", view: "galaxy" })} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go({ page: "atlas", view: "galaxy" })}>
      {paused ? (
        <div className="galaxy galaxy-mini" aria-hidden="true" />
      ) : (
        <Suspense fallback={<div className="galaxy galaxy-mini" aria-hidden="true" />}>
          <Galaxy mode="mini" highlight={todayIds} paused={paused} />
        </Suspense>
      )}
      <div className="galaxy-panel-copy">
        <p className="eyebrow eyebrow-light">{t("你的词汇星图")}</p>
        <h3>{boldNum(t("已点亮 {n} 颗星", { n: "\0" }), learned)}</h3>
        <p>
          {learned
            ? t("还有 {n} 颗在等你。金色是今天新点亮的。", { n: fmtNum(total - learned) })
            : t("{total} 个词是 {total} 颗星。学会一个，就点亮一颗。", { total: fmtNum(total) })}
        </p>
        <span className="btn btn-glass">
          {t("进入星图")} <ArrowRight size={18} />
        </span>
      </div>
    </section>
  );
}

function WordOfDay() {
  const atlas = useAtlas();
  const pick = useMemo(() => {
    const pool = atlas.words.filter((w) => w.cefr >= 2 && w.media & 1);
    const list = pool.length ? pool : atlas.words;
    return list[hashSeed(dayKey()) % list.length];
  }, [atlas]);
  const { entry } = useEntry(pick?.id);
  if (!pick) return null;
  return (
    <section className="panel wotd" onClick={() => openWord(pick.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openWord(pick.id)} aria-label={t("今日一词：{word}", { word: pick.word })}>
      <Illustration src={atlas.img(pick)} word={pick.word} topic={pick.topic} className="wotd-art" />
      <div className="wotd-body">
        <h3 className="eyebrow">{t("今日一词")}</h3>
        <p className="wotd-word" lang="en">
          {pick.word}
        </p>
        {entry && (
          <div onClick={(e) => e.stopPropagation()}>
            <Pronounce entry={entry} refw={pick} />
          </div>
        )}
        <p className="wotd-zh" title={pick.zh}>
          {pick.zh}
        </p>
        {entry?.ex[0] && (
          <p className="wotd-ex" lang="en">
            <Highlight text={entry.ex[0].en} word={entry.w} />
          </p>
        )}
      </div>
    </section>
  );
}

function LevelPath({ onOpenPlacement }: { onOpenPlacement: () => void }) {
  const atlas = useAtlas();
  const cards = useStore((s) => s.progress.cards);
  const start = useStore((s) => s.settings.startLevel);
  const levels = useMemo(() => {
    const out = atlas.cefr.map((name) => ({ name, total: 0, seen: 0, mastered: 0 }));
    for (const w of atlas.words) {
      const l = out[w.cefr];
      l.total++;
      const c = cards[w.id];
      if (c) {
        l.seen++;
        if (isMastered(c)) l.mastered++;
      }
    }
    return out;
  }, [atlas, cards]);
  const NAMES = [t("入门"), t("基础"), t("进阶"), t("中高"), t("高级"), t("精通")];
  return (
    <section className="panel path-panel">
      <div className="panel-head">
        <h3 className="eyebrow">{t("学习路线 · 从 A1 到 C2")}</h3>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <span className="legend">
            <i className="lg-seen" /> {t("已学")} <i className="lg-done" /> {t("已掌握")}
          </span>
          <button type="button" className="link" onClick={onOpenPlacement}>
            <Sparkles size={14} /> {t("2 分钟测词汇量")}
          </button>
        </div>
      </div>
      <ol className="route">
        {levels.map((l, i) => {
          const seen = l.seen / Math.max(1, l.total);
          const done = l.mastered / Math.max(1, l.total);
          return (
            <li key={l.name} className={`${i === start ? "is-start" : ""} ${l.seen ? "is-on" : ""}`}>
              <button
                onClick={() => go({ page: "atlas", level: l.name })}
                aria-label={t("{level} {name}，已学 {seen} / {total}", {
                  level: l.name,
                  name: NAMES[i],
                  seen: fmtNum(l.seen),
                  total: fmtNum(l.total),
                })}
              >
                <span className="station" style={{ "--seen": seen, "--done": done } as React.CSSProperties}>
                  <b>{l.name}</b>
                </span>
                <span className="station-name">{NAMES[i]}</span>
                <span className="station-count">
                  {fmtNum(l.seen)}
                  <small>/{fmtNum(l.total)}</small>
                </span>
                {i === start && <span className="station-flag">{t("起点")}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Topics() {
  const atlas = useAtlas();
  const counts = useMemo(() => {
    const c = new Array(atlas.topics.length).fill(0);
    atlas.words.forEach((w) => c[w.topic]++);
    return c;
  }, [atlas]);
  return (
    <section className="topics-panel">
      <div className="panel-head">
        <h3 className="eyebrow">{t("按雅思话题探索")}</h3>
        <button className="link" onClick={() => go({ page: "atlas" })}>
          {t("打开图鉴")}
        </button>
      </div>
      <ul className="topic-tiles">
        {atlas.topics.map(([key, name], i) => (
          <li key={key}>
            <button onClick={() => go({ page: "atlas", topic: key })}>
              <img src={`${BRAND}/topic-${key}.webp`} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
              <span>
                <b>{name}</b>
                <small>{t("{n} 个词", { n: fmtNum(counts[i]) })}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
