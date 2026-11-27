import type { Category, Confidence } from "./contract";
import { categoryColor, type Scheme } from "./paint";

/** Color chip for a category, with its pattern drawn on top (so color is never the only cue). */
export function Swatch({ category, scheme, confidence }: { category?: Category; scheme: Scheme; confidence?: Confidence }) {
  const cls = ["wm-swatch"];
  if (!category) cls.push("wm-swatch-nodata");
  if (category?.pattern === "hatch") cls.push("wm-pat-cross");
  if (confidence === "regional") cls.push("wm-pat-hatch");
  if (confidence === "state") cls.push("wm-pat-dots", "wm-swatch-light");
  return <span className={cls.join(" ")} style={category ? { backgroundColor: categoryColor(category.color, scheme) } : undefined} aria-hidden="true" />;
}
