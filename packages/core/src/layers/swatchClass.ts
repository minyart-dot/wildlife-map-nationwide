// Swatch classes, shared by the React <Swatch> (map legend, details panel) and the plain-TS embed
// card and report, so every swatch uses the same pattern cues (see layers/swatch.css).
import type { Category, Confidence } from "./contract";

export function swatchClass(category?: Category, confidence?: Confidence): string {
  const cls = ["wm-swatch"];
  if (!category) cls.push("wm-swatch-nodata");
  if (category?.pattern === "hatch") cls.push("wm-pat-cross");
  if (confidence === "regional") cls.push("wm-pat-hatch");
  if (confidence === "state") cls.push("wm-pat-dots", "wm-swatch-light");
  return cls.join(" ");
}
