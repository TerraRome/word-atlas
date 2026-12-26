import { t } from "./i18n";

export function formatTodayDate(date: Date, loc: string): string {
  return new Intl.DateTimeFormat(loc, {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}

export function formatWeekdayNarrow(date: Date, loc: string): string {
  return new Intl.DateTimeFormat(loc, { weekday: "narrow" }).format(date);
}

export function formatGreeting(hour: number): string {
  if (hour < 5) return t("夜深了，探索者。");
  if (hour < 11) return t("早上好，探索者。");
  if (hour < 14) return t("中午好，探索者。");
  if (hour < 18) return t("下午好，探索者。");
  return t("晚上好，探索者。");
}
