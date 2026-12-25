import { getLang, type Lang } from "./index";

export const TOPIC_ID: Record<string, string> = {
  education: "Pendidikan",
  work: "Pekerjaan",
  technology: "Teknologi",
  science: "Sains",
  environment: "Lingkungan",
  health: "Kesehatan",
  society: "Masyarakat",
  government: "Pemerintahan",
  economy: "Ekonomi",
  media: "Media",
  arts: "Seni",
  travel: "Perjalanan",
  city: "Kota",
  nature: "Alam",
  daily: "Sehari-hari",
  emotion: "Emosi",
  thinking: "Pemikiran",
  sport: "Olahraga",
  history: "Sejarah",
};

export function localizeTopics(
  topics: readonly [string, string][],
  lang: Lang = getLang(),
): [string, string][] {
  if (lang === "zh") return topics.map(([k, name]) => [k, name]);
  return topics.map(([k, name]) => [k, TOPIC_ID[k] ?? name]);
}
