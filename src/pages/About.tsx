import { ArrowUpRight, Database, Github, Heart } from "lucide-react";
import { useAtlas } from "../atlas/context";
import { REPO_URL } from "../config";
import { fmtNum, t } from "../lib/i18n";

const BASE = import.meta.env.BASE_URL;
const CC_BY_4_URL = "https://creativecommons.org/licenses/by/4.0/";
const CODE_TOKENS = /(data\/word-atlas\.json|\.csv|public\/atlas)/g;

function renderWithCode(text: string) {
  return text.split(CODE_TOKENS).map((part, i) =>
    i % 2 === 1 ? <code key={i}>{part}</code> : part,
  );
}

export function About() {
  const atlas = useAtlas();
  return (
    <div className="page about">
      <header className="about-hero">
        <img src={`${BASE}brand/og.webp`} alt="" />
        <div>
          <p className="eyebrow">{t("关于 Word Atlas")}</p>
          <h1 className="display">{t("一词一画，点亮雅思。")}</h1>
          <p className="lede">
            {t(
              "Word Atlas 把雅思阅读 8000 词整理成 {count} 个词条。每个词一幅原创插画，一句日常例句，一句雅思例句，配英美发音、常用搭配和易混提示。学会一个，就在你的星图上点亮一颗星。",
              { count: fmtNum(atlas.count) },
            )}
          </p>
          <p className="lede">
            {t("它免费、开源、无需注册。代码采用 MIT 协议，任何人都可以自由使用。")}
          </p>
          <p className="lede">
            {t("内容与翻译许可：")}{" "}
            <a className="link" href={CC_BY_4_URL} target="_blank" rel="noreferrer">
              Word Atlas contributors — CC BY 4.0
            </a>
          </p>
          <div className="about-actions">
            <a className="btn btn-primary" href={REPO_URL} target="_blank" rel="noreferrer">
              <Github size={18} /> {t("在 GitHub 上查看")}
            </a>
            <a className="btn btn-ghost" href={`${REPO_URL}/tree/main/data`} target="_blank" rel="noreferrer">
              <Database size={18} /> {t("下载词库 JSON / CSV")}
            </a>
          </div>
        </div>
      </header>

      <div className="about-grid">
        <section className="panel">
          <h3 className="eyebrow">{t("为什么记得住")}</h3>
          <ul className="feature-list">
            <li>
              <b>{t("先看见。")}</b>
              {t("每个词都有一幅画，画的就是第一句例句里发生的事。")}
            </li>
            <li>
              <b>{t("再想起。")}</b>
              {t("选义、看图补句、听音辨词、拼写，从认得走到会写。")}
            </li>
            <li>
              <b>{t("刚好在快忘时重逢。")}</b>
              {t("FSRS 是新版 Anki 用的开源记忆算法，只在你快要遗忘时安排复习。")}
            </li>
            <li>
              <b>{t("分数诚实。")}</b>
              {t("只算第一次作答。答错的词会换个题型再见一面，但不会抬高正确率。")}
            </li>
            <li>
              <b>{t("进度只属于你。")}</b>
              {t("没有账号，没有服务器，数据存在你的浏览器里，随时能导出。")}
            </li>
          </ul>
        </section>

        <section className="panel">
          <h3 className="eyebrow">{t("快捷键")}</h3>
          <dl className="keys">
            <div>
              <dt>
                <kbd>⌘</kbd>
                <kbd>K</kbd> {t("或")} <kbd>/</kbd>
              </dt>
              <dd>{t("搜索任何词")}</dd>
            </div>
            <div>
              <dt>
                <kbd>1</kbd>–<kbd>4</kbd>
              </dt>
              <dd>{t("选择答案")}</dd>
            </div>
            <div>
              <dt>
                <kbd>Enter</kbd>
              </dt>
              <dd>{t("确认 / 继续")}</dd>
            </div>
            <div>
              <dt>
                <kbd>←</kbd> <kbd>→</kbd>
              </dt>
              <dd>{t("词卡里切换上一个、下一个")}</dd>
            </div>
            <div>
              <dt>
                <kbd>Esc</kbd>
              </dt>
              <dd>{t("关闭弹窗")}</dd>
            </div>
          </dl>
        </section>

        <section className="panel">
          <h3 className="eyebrow">{t("内容从哪里来")}</h3>
          <p className="muted">
            {t(
              "释义、例句、搭配和提示由大语言模型按统一的词典规范重新撰写；插画由图像模型按统一画风逐词绘制；发音和朗读由 ElevenLabs 合成（已有音频使用英音 Alice / 美音 Sarah，2026 年起新增与更新音频使用替代声线英音 Alicia / 美音 Talia）。所有内容都经过结构和一致性的自动校验，但没有逐条人工审校。看到错的地方，欢迎在 GitHub 提 Issue，或者直接改数据提 PR。",
            )}
          </p>
          <p className="muted">
            {t("印尼语界面与词条翻译由 AI 辅助生成，并经过抽样检查，遵循 Word Atlas contributors — CC BY 4.0 许可。")}
          </p>
          <p className="muted">
            {t("Word Atlas 不是官方雅思词表，也不承诺提分。它只想把背单词这件事，做得好看一点、扎实一点。")}
          </p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">{t("给开发者")}</h3>
          <p className="muted">
            {renderWithCode(
              t(
                "data/word-atlas.json 和 .csv 是完整词库；public/atlas 里是网页用的分块数据、插画和音频。拿去做 Anki 牌组、背词小程序、浏览器插件，或者 AI 应用的评测集，署名即可。",
              ),
            )}
          </p>
          <a className="link" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer">
            {t("阅读文档")} <ArrowUpRight size={14} />
          </a>
        </section>
      </div>
      <p className="colophon">
        <Heart size={14} /> {t("做给每一个在背单词的人。")}
      </p>
    </div>
  );
}
