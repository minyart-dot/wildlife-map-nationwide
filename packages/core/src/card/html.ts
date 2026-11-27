// Small HTML helpers for the plain-TS embed card and report (no React on those pages).
import { formatDate } from "../layers/contract";
import { categoryColor, type Scheme } from "../layers/paint";
import { swatchClass } from "../layers/swatchClass";
import type { StatusRow } from "./resolve";

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Only http(s) links are ever put in an href (data URLs come from our own pipeline, but still). */
export const safeUrl = (u: string | undefined) => (u && /^https?:\/\//i.test(u) ? u : null);

/** Same swatch (color + pattern cues) as the map legend and details panel. */
export function swatchHtml(r: StatusRow, scheme: Scheme): string {
  const style = r.category ? ` style="background-color:${esc(categoryColor(r.category.color, scheme))}"` : "";
  return `<span class="${swatchClass(r.state === "status" ? r.category : undefined, r.record?.confidence)}"${style} aria-hidden="true"></span>`;
}

export function badgeHtml(r: StatusRow): string {
  if (!r.record || !r.confidence) return "";
  return `<span class="wm-badge wm-badge-${esc(r.record.confidence)}" title="${esc(r.confidence.long)}">${esc(r.confidence.short)}</span>`;
}

export const dateHtml = (iso: string | undefined) => (iso ? `<time datetime="${esc(iso)}">${esc(formatDate(iso))}</time>` : "");

/** "Light"/"dark" for a theme setting ("auto" follows the device). */
export function resolveScheme(theme: "light" | "dark" | "auto"): Scheme {
  if (theme !== "auto") return theme;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
