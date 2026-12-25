import { ArrowRight, Sparkles } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useAtlas } from "../atlas/context";
import { fmtNum, t } from "../lib/i18n";
import { store } from "../store/store";

const PlacementModal = lazy(() => import("../ui/PlacementModal").then((m) => ({ default: m.PlacementModal })));

const LEVELS = [
  ["A2", t("基础"), t("日常词还不太稳")],
  ["B1", t("进阶"), t("目标 5.5 – 6 分")],
  ["B2", t("中高"), t("目标 6.5 – 7 分")],
  ["C1", t("高级"), t("冲刺 7.5 分以上")],
];

export function Onboarding() {
  const atlas = useAtlas();
  const [level, setLevel] = useState(1);
  const [goal, setGoal] = useState(10);
  const [placementOpen, setPlacementOpen] = useState(false);
  const finish = () => store.settings({ onboarded: true, startLevel: atlas.cefr.indexOf(LEVELS[level][0]), dailyNew: goal });
  return (
    <div className="onboard" role="dialog" aria-modal="true" aria-label={t("欢迎")}>
      <div className="onboard-card">
        <img className="onboard-art" src={`${import.meta.env.BASE_URL}brand/hero.webp`} alt="" />
        <div className="onboard-body">
          <p className="eyebrow">{t("欢迎来到 Word Atlas")}</p>
          <h1 className="display">
            {t("{count} 颗星，等你一颗颗点亮。", { count: fmtNum(atlas.count) })}
          </h1>
          <fieldset>
            <legend>{t("你从哪里出发？")}</legend>
            <div className="choice-grid">
              {LEVELS.map(([code, name, desc], i) => (
                <button key={code} type="button" className={`choice ${level === i ? "is-on" : ""}`} onClick={() => setLevel(i)} aria-pressed={level === i}>
                  <span className={`chip chip-level lv-${code}`}>{code}</span>
                  <b>{name}</b>
                  <small>{desc}</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPlacementOpen(true)}
              style={{ width: "100%", height: 40, fontSize: 13.5 }}
            >
              <Sparkles size={15} /> {t("不确定等级？2 分钟测一下")}
            </button>
          </fieldset>
          <fieldset>
            <legend>{t("每天点亮几颗新星？")}</legend>
            <div className="segmented segmented-wide">
              {[5, 10, 15, 20].map((n) => (
                <button key={n} type="button" className={goal === n ? "is-on" : ""} onClick={() => setGoal(n)} aria-pressed={goal === n}>
                  {n === 10 ? t("{n} 颗 · 推荐", { n }) : t("{n} 颗", { n })}
                </button>
              ))}
            </div>
          </fieldset>
          <button type="button" className="btn btn-primary btn-xl" onClick={finish}>
            {t("出发")} <ArrowRight size={20} />
          </button>
          <p className="muted">{t("不用注册。进度只留在这台设备上，随时可以在「我的」里修改。")}</p>
        </div>
      </div>
      {placementOpen && (
        <Suspense fallback={null}>
          <PlacementModal
            open={placementOpen}
            onClose={() => setPlacementOpen(false)}
            onApplied={() => store.settings({ dailyNew: goal })}
          />
        </Suspense>
      )}
    </div>
  );
}
