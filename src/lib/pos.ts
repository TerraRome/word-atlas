/** Known part-of-speech labels used across atlas glosses (without trailing dot). */
export const POS_TAGS = [
  "abbr",
  "adj",
  "adv",
  "art",
  "aux",
  "conj",
  "det",
  "excl",
  "int",
  "interj",
  "modal",
  "n",
  "num",
  "phr",
  "prep",
  "pron",
  "v",
  "vi",
  "vt",
] as const;

export const POS_PREFIX = new RegExp(`^(${POS_TAGS.join("|")})\\.(?:\\s+|$)`, "i");

/** Extract the lowercase part-of-speech tag at the start of a gloss (e.g. `"n. wind"` -> `"n"`). */
export function posOf(gloss: string): string {
  const m = gloss.trim().match(POS_PREFIX);
  return m ? m[1].toLowerCase() : "";
}

/** Remove a leading part-of-speech prefix from a gloss (e.g. `"n. wind"` -> `"wind"`). */
export function stripPos(sense: string): string {
  return sense.trim().replace(POS_PREFIX, "");
}
