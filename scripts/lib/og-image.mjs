// Open Graph share images (1200×630 PNG), rendered without a browser: build an SVG string, then
// rasterize it with @resvg/resvg-js (prebuilt native binary; works in Cloudflare Pages' build).
//
// Font: Inter (SIL Open Font License 1.1) from the @expo-google-fonts/inter npm package, which
// ships TTF files (resvg can't read WOFF). System fonts are never loaded, so output is the same
// on every machine.
import { createRequire } from "node:module";
import { renderAsync } from "@resvg/resvg-js";
import { esc, formatDate, statusFor } from "./county-pages.mjs";
import { encodePalettePng } from "./png.mjs";

const require = createRequire(import.meta.url);
export const FONT_FILES = [
  require.resolve("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf"),
  require.resolve("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf"),
];

export const OG_W = 1200;
export const OG_H = 630;
const PAD = 60;
const NEUTRAL = "#c9ced2";
const HEX = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;
const CONF = { official: "Official", regional: "Regional (counties assigned by us)", state: "Statewide status" };

/** Rough text width for Inter (no shaping available here): good enough to fit and truncate. */
const textWidth = (s, size, bold) => [...s].reduce((w, ch) => w + (ch === " " ? 0.28 : /[A-Z0-9]/.test(ch) ? 0.68 : /[il.,'’:|!]/.test(ch) ? 0.3 : /[mwMW]/.test(ch) ? 0.88 : 0.56), 0) * size * (bold ? 1.05 : 1);

/** Cut `s` with an ellipsis so it fits `max` px. */
function fit(s, size, max, bold) {
  if (textWidth(s, size, bold) <= max) return s;
  let t = s;
  while (t.length > 1 && textWidth(t + "…", size, bold) > max) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

/** Largest font size from `sizes` at which `s` fits in `max` px (else the smallest, truncated). */
function fitSize(s, sizes, max, bold) {
  for (const z of sizes) if (textWidth(s, z, bold) <= max) return { size: z, text: s };
  const z = sizes[sizes.length - 1];
  return { size: z, text: fit(s, z, max, bold) };
}

const text = (x, y, size, fill, s, bold = false) =>
  `<text x="${x}" y="${y}" font-family="Inter" font-size="${size}"${bold ? ' font-weight="700"' : ""} fill="${fill}">${esc(s)}</text>`;

function frame(site, inner) {
  const p = HEX.test(site.theme.primary) ? site.theme.primary : "#1f6f5c";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
<defs>
<pattern id="hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="12" fill="#000" fill-opacity=".45"/></pattern>
<pattern id="cross" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 0L12 12M12 0L0 12" stroke="#000" stroke-opacity=".45" stroke-width="3"/></pattern>
<pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2.2" fill="#000" fill-opacity=".45"/></pattern>
</defs>
<rect width="${OG_W}" height="${OG_H}" fill="#ffffff"/>
<rect width="${OG_W}" height="96" fill="${p}"/>
${text(PAD, 62, 38, "#ffffff", fit(site.name, 38, OG_W - 2 * PAD, true), true)}
<rect y="${OG_H - 10}" width="${OG_W}" height="10" fill="${p}"/>
${inner}
</svg>`;
}

/** Swatch: category color, plus a pattern for hatch categories / lower-confidence statuses. */
function swatch(x, y, size, st) {
  if (st.kind === "nodata") return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="10" fill="#ffffff" stroke="#8a9196" stroke-width="3" stroke-dasharray="8 6"/>`;
  const color = HEX.test(st.cat.color) ? st.cat.color : NEUTRAL;
  const overlay =
    st.cat.pattern === "hatch" ? "cross" : st.rec.confidence === "regional" ? "hatch" : st.rec.confidence === "state" ? "dots" : null;
  return [
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="10" fill="${color}"/>`,
    overlay && `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="10" fill="url(#${overlay})"/>`,
    `<rect x="${x + 1}" y="${y + 1}" width="${size - 2}" height="${size - 2}" rx="9" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="2"/>`,
  ]
    .filter(Boolean)
    .join("");
}

/**
 * SVG for one county's share image.
 * @param {{site:any, county:{fips:string,full:string,state:string}, main?:{data:any}, others?:{data:any}[]}} o
 */
export function countyOgSvg({ site, county, main, others = [] }) {
  const max = OG_W - 2 * PAD;
  const name = fitSize(county.full, [72, 64, 56, 48], max, true);
  const parts = [text(PAD, 190, name.size, "#1a1c1e", name.text, true), text(PAD, 240, 34, "#4f5459", fit(county.state, 34, max), false)];

  if (main) {
    const d = main.data;
    const st = statusFor(d, county.fips);
    parts.push(text(PAD, 310, 28, "#4f5459", fit(d.title, 28, max), true));
    parts.push(swatch(PAD, 330, 84, st));
    const lx = PAD + 108;
    const label = fitSize(st.kind === "data" ? st.cat.label : "No data", [46, 40, 34], OG_W - PAD - lx, true);
    parts.push(text(lx, 380, label.size, "#1a1c1e", label.text, true));
    const sub = st.kind === "data" ? `${CONF[st.rec.confidence]} · as of ${formatDate(d.asOf)}` : `No record for this county · layer as of ${formatDate(d.asOf)}`;
    parts.push(text(lx, 412, 24, "#4f5459", fit(sub, 24, OG_W - PAD - lx), false));
  } else {
    parts.push(text(PAD, 340, 30, "#4f5459", "Wildlife, pests and land risk, county by county", false));
  }

  // Other layers: one line each while space allows.
  const lines = others.slice(0, others.length > 3 ? 2 : 3).map((o) => {
    const st = statusFor(o.data, county.fips);
    return `${o.data.title}: ${st.kind === "data" ? st.cat.label : "No data"}`;
  });
  if (others.length > 3) lines.push(`+ ${others.length - 2} more layers on the county page`);
  lines.forEach((l, i) => parts.push(text(PAD, 476 + i * 38, 26, "#33383c", fit(l, 26, max), false)));
  parts.push(text(PAD, 600, 20, "#5d6368", "Free county map · sources, dates and confidence on the page · data CC BY 4.0", false));
  return frame(site, parts.join("\n"));
}

/** Word-wrap `s` into at most `maxLines` lines of `max` px (the last one truncated). */
function wrap(s, size, max, bold, maxLines) {
  const lines = [];
  let cur = "";
  for (const w of s.split(/\s+/)) {
    const next = cur ? `${cur} ${w}` : w;
    if (textWidth(next, size, bold) > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) shown[maxLines - 1] = fit(lines.slice(maxLines - 1).join(" "), size, max, bold);
  return shown;
}

/** SVG for the site's generic share image (home page, index pages). */
export function siteOgSvg({ site, layerTitles = [] }) {
  const max = OG_W - 2 * PAD;
  const desc = wrap(site.description || "Free county map of U.S. wildlife, pests, disease and land risk.", 44, max, true, 3);
  const parts = desc.map((l, i) => text(PAD, 190 + i * 58, 44, "#1a1c1e", l, true));
  const lay = layerTitles.length ? wrap(`Layers: ${layerTitles.join(" · ")}`, 28, max, false, 2) : [];
  lay.forEach((l, i) => parts.push(text(PAD, 400 + i * 40, 28, "#33383c", l, false)));
  parts.push(text(PAD, 520, 28, "#4f5459", "Every U.S. county · tap a county for sources and dates", false));
  parts.push(text(PAD, 600, 20, "#5d6368", "Free and open · data from public agencies · CC BY 4.0", false));
  return frame(site, parts.join("\n"));
}

/**
 * Rasterize an SVG string to palette-PNG bytes. Rendering and compression run on libuv's thread
 * pool, so callers can keep several in flight.
 */
export async function renderPng(svg) {
  const img = await renderAsync(svg, { font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: "Inter" } });
  return encodePalettePng(img.pixels, img.width, img.height);
}
