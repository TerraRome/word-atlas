import type { Lang } from "../../store/store";
import { browse } from "./browse";
import { intro } from "./intro";
import { me } from "./me";
import { shared } from "./shared";
import { study } from "./study";

export type { Lang };
export type Params = Record<string, string | number>;

const SETTINGS_KEY = "word-atlas:settings";

export const DICT_ID: Record<string, string> = {
  ...shared,
  ...me,
  ...study,
  ...browse,
  ...intro,
};

export function readStoredLang(): Lang | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage?.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lang?: unknown } | null;
    return parsed?.lang === "zh" || parsed?.lang === "id" ? parsed.lang : null;
  } catch {
    return null;
  }
}

function readInitialLang(): Lang {
  return readStoredLang() ?? "id";
}

let activeLang: Lang = readInitialLang();

export function getLang(): Lang {
  return activeLang;
}

export function setLang(lang: Lang): void {
  activeLang = lang;
}

export function locale(): "id-ID" | "zh-CN" {
  return activeLang === "zh" ? "zh-CN" : "id-ID";
}

export function fmtNum(n: number): string {
  return n.toLocaleString(locale());
}

function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

export function translate(lang: Lang, key: string, params?: Params): string {
  const template = lang === "zh" ? key : (DICT_ID[key] ?? key);
  return interpolate(template, params);
}

export function t(key: string, params?: Params): string {
  return translate(activeLang, key, params);
}
