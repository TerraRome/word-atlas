import type { Atlas, Entry } from "../atlas/types";
import { getLang, t } from "../lib/i18n";
import { toast } from "./Toast";

const SERIF =
  '"Fraunces Variable", "Songti SC", "Noto Serif SC", Georgia, serif';
const SANS =
  '-apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

const HAN_RE = /[\u4e00-\u9fff]/;

function wrapByChar(
  ctx: Pick<CanvasRenderingContext2D, "measureText">,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of Array.from(text)) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Wrap text to fit `maxWidth` on a 2D canvas:
 * - by character when the text contains Chinese characters
 * - by word otherwise, breaking any single overlong word by character
 */
export function wrapCanvasText(
  ctx: Pick<CanvasRenderingContext2D, "measureText">,
  text: string,
  maxWidth: number,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (HAN_RE.test(trimmed)) return wrapByChar(ctx, trimmed, maxWidth);

  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
      continue;
    }
    if (line) {
      lines.push(line);
      line = "";
    }
    if (ctx.measureText(word).width <= maxWidth) {
      line = word;
    } else {
      const chunks = wrapByChar(ctx, word, maxWidth);
      lines.push(...chunks.slice(0, -1));
      line = chunks[chunks.length - 1] ?? "";
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clampLines(
  ctx: Pick<CanvasRenderingContext2D, "measureText">,
  lines: string[],
  maxLines: number,
  maxWidth: number,
): string[] {
  if (lines.length <= maxLines) return lines;
  const out = lines.slice(0, maxLines);
  let last = out[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  out[maxLines - 1] = `${last}…`;
  return out;
}

export interface WordCardLayout {
  pos: string;
  posX: number;
  posY: number;
  meaningX: number;
  meaningLines: string[];
  meaningLineHeight: number;
  exEnY: number;
  exEnLines: string[];
  exEnLineHeight: number;
  exZhY: number;
  exZhLines: string[];
  exZhLineHeight: number;
}

export function layoutWordCardText(
  ctx: Pick<CanvasRenderingContext2D, "font" | "measureText">,
  e: Pick<Entry, "senses" | "ex">,
  lang: "id" | "zh",
  opts: { pad: number; art: number; startY: number; footerY: number },
): WordCardLayout {
  const { pad, art, startY, footerY } = opts;
  const pos = e.senses[0]?.pos ?? "";
  ctx.font = `italic 400 38px ${SERIF}`;
  const posW = pos ? ctx.measureText(`${pos}  `).width : 0;

  ctx.font = `600 40px ${SANS}`;
  const sep = lang === "zh" ? "；" : "; ";
  const meaningText = e.senses
    .slice(0, 2)
    .map((s) => s.zh)
    .filter(Boolean)
    .join(sep);
  const maxMeaningW = Math.max(120, art - posW);
  const meaningLineHeight = 50;
  const meaningLines = clampLines(ctx, wrapCanvasText(ctx, meaningText, maxMeaningW), 2, maxMeaningW);

  const exEnY = meaningLines.length > 1 ? startY + meaningLineHeight + 62 : startY + 76;
  const exEnLineHeight = 50;
  const exZhLineHeight = 44;
  let exEnLines: string[] = [];
  let exZhLines: string[] = [];

  if (e.ex[0]) {
    ctx.font = `italic 400 36px ${SERIF}`;
    exEnLines = wrapCanvasText(ctx, `“${e.ex[0].en}”`, art).slice(0, 3);
    ctx.font = `400 30px ${SANS}`;
    exZhLines = e.ex[0].zh ? clampLines(ctx, wrapCanvasText(ctx, e.ex[0].zh, art), 2, art) : [];

    const maxExY = footerY - 18;
    const lastBaseline = () =>
      exZhLines.length > 0
        ? exEnY + exEnLines.length * exEnLineHeight + 6 + (exZhLines.length - 1) * exZhLineHeight
        : exEnY + Math.max(0, exEnLines.length - 1) * exEnLineHeight;
    while (lastBaseline() > maxExY) {
      if (exZhLines.length > 1) exZhLines = clampLines(ctx, exZhLines, 1, art);
      else if (exEnLines.length > 1) exEnLines = exEnLines.slice(0, -1);
      else if (exZhLines.length > 0) exZhLines = [];
      else break;
    }
  }

  return {
    pos,
    posX: pad,
    posY: startY,
    meaningX: pad + posW,
    meaningLines,
    meaningLineHeight,
    exEnY,
    exEnLines,
    exEnLineHeight,
    exZhY: exEnY + exEnLines.length * exEnLineHeight + 6,
    exZhLines,
    exZhLineHeight,
  };
}

export async function renderWordCard(atlas: Atlas, e: Entry) {
  const W = 1080;
  const H = 1440;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  await Promise.all([
    document.fonts.load(`600 120px ${SERIF}`),
    document.fonts.load(`italic 400 40px ${SERIF}`),
  ]).catch(() => null);

  ctx.fillStyle = "#F3ECDF";
  ctx.fillRect(0, 0, W, H);
  const pad = 72;
  const art = W - pad * 2;
  const src = atlas.img(e);
  ctx.save();
  roundRect(ctx, pad, pad, art, art * 0.78, 36);
  ctx.clip();
  ctx.fillStyle = "#EAE1D0";
  ctx.fillRect(pad, pad, art, art * 0.78);
  if (src) {
    try {
      const img = await loadImage(src);
      const crop = img.width * 0.78;
      ctx.drawImage(
        img,
        0,
        (img.height - crop) / 2,
        img.width,
        crop,
        pad,
        pad,
        art,
        art * 0.78,
      );
    } catch {
      /* keep the plain plate */
    }
  }
  ctx.restore();

  let y = pad + art * 0.78 + 120;
  ctx.fillStyle = "#1E2640";
  ctx.font = `600 ${e.w.length > 12 ? 92 : 120}px ${SERIF}`;
  ctx.fillText(e.w, pad, y, art);
  y += 62;
  ctx.font = `400 34px ${SANS}`;
  ctx.fillStyle = "#6B6F80";
  ctx.fillText(
    [e.uk && t("英 {ipa}", { ipa: e.uk }), e.us && e.us !== e.uk && t("美 {ipa}", { ipa: e.us })]
      .filter(Boolean)
      .join("    "),
    pad,
    y,
    art,
  );
  y += 72;
  const layout = layoutWordCardText(ctx, e, getLang(), { pad, art, startY: y, footerY: H - 120 });
  if (layout.pos) {
    ctx.fillStyle = "#C4573A";
    ctx.font = `italic 400 38px ${SERIF}`;
    ctx.fillText(layout.pos, layout.posX, layout.posY);
  }
  ctx.fillStyle = "#1E2640";
  ctx.font = `600 40px ${SANS}`;
  layout.meaningLines.forEach((line, i) => {
    ctx.fillText(line, layout.meaningX, layout.posY + i * layout.meaningLineHeight);
  });
  if (layout.exEnLines.length) {
    ctx.font = `italic 400 36px ${SERIF}`;
    ctx.fillStyle = "#3C4560";
    layout.exEnLines.forEach((line, i) => {
      ctx.fillText(line, pad, layout.exEnY + i * layout.exEnLineHeight);
    });
  }
  if (layout.exZhLines.length) {
    ctx.font = `400 30px ${SANS}`;
    ctx.fillStyle = "#7A7C88";
    layout.exZhLines.forEach((line, i) => {
      ctx.fillText(line, pad, layout.exZhY + i * layout.exZhLineHeight);
    });
  }
  ctx.fillStyle = "rgba(30,38,64,.14)";
  ctx.fillRect(pad, H - 120, art, 2);
  ctx.fillStyle = "#1E2640";
  ctx.font = `600 34px ${SERIF}`;
  ctx.fillText("Word Atlas", pad, H - 62);
  ctx.font = `400 26px ${SANS}`;
  ctx.fillStyle = "#7A7C88";
  const tag = t("一词一画，点亮雅思");
  ctx.fillText(tag, W - pad - ctx.measureText(tag).width, H - 64);
  return c;
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name: unknown }).name === "AbortError"
  );
}

/**
 * Share a PNG blob via Web Share API when supported; if the user cancels
 * (`AbortError`), do nothing, otherwise gracefully fall back to downloading the PNG.
 */
export async function shareOrDownloadPng(
  blob: Blob,
  filename: string,
  savedMessage: string,
  title?: string,
): Promise<"shared" | "cancelled" | "downloaded"> {
  const file = new File([blob], filename, { type: "image/png" });
  if (
    typeof navigator !== "undefined" &&
    navigator.canShare?.({ files: [file] }) &&
    typeof navigator.share === "function"
  ) {
    try {
      await navigator.share(
        title ? { files: [file], title } : { files: [file] },
      );
      return "shared";
    } catch (err) {
      if (isAbortError(err)) return "cancelled";
      /* Non-AbortError (e.g. NotAllowedError / DataError): fall back to file download */
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(savedMessage, "ok");
  return "downloaded";
}

export async function shareWord(atlas: Atlas, e: Entry) {
  try {
    const canvas = await renderWordCard(atlas, e);
    const blob = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, "image/png"),
    );
    if (!blob) throw new Error("no blob");
    await shareOrDownloadPng(
      blob,
      `word-atlas-${e.id}.png`,
      t("分享卡片已保存"),
      e.w,
    );
  } catch {
    toast(t("卡片生成失败，请稍后再试"), "warn");
  }
}
