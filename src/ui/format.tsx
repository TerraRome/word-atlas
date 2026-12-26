import type { ReactNode } from "react";
import { fmtNum } from "../lib/i18n";

/** Render a localized template containing `{n}` with the formatted value wrapped in `<b>` or `<strong>`. */
export function boldCount(template: string, value: number | string, tag: "b" | "strong" = "b"): ReactNode {
  const idx = template.indexOf("{n}");
  if (idx === -1) return template;
  const text = typeof value === "number" ? fmtNum(value) : value;
  const Tag = tag;
  return (
    <>
      {template.slice(0, idx)}
      <Tag>{text}</Tag>
      {template.slice(idx + 3)}
    </>
  );
}
