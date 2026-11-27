import type { Category, Confidence } from "./contract";
import { categoryColor, type Scheme } from "./paint";
import { swatchClass } from "./swatchClass";

/** Color chip for a category, with its pattern drawn on top (so color is never the only cue). */
export function Swatch({ category, scheme, confidence }: { category?: Category; scheme: Scheme; confidence?: Confidence }) {
  return <span className={swatchClass(category, confidence)} style={category ? { backgroundColor: categoryColor(category.color, scheme) } : undefined} aria-hidden="true" />;
}
