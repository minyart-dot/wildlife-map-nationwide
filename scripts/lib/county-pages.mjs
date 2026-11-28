// Pure HTML/XML builders for the static county pages (used by scripts/county-pages.mjs and tests).
//
//   /county/                      states index
//   /county/<st>/                 counties in a state
//   /county/<st>/<slug>/          one county: every layer the site shows, links, map link
//   /sitemap.xml, /robots.txt
//
// Plain HTML with a small inline <style>: no React, no MapLibre, no scripts. Every piece of text
// that goes into HTML passes through esc(). Paths are relative so a site works at any root.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { importTs } from "./load-ts.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const contract = await importTs(join(root, "packages", "core", "src", "layers", "contract.ts"));
/** @type {(iso: string) => string} */
export const formatDate = contract.formatDate;
const CONFIDENCE_LABEL = contract.CONFIDENCE_LABEL;
const isStale = contract.isStale;

/** Help text next to every "Follow updates" feed link (app, county pages, feeds). */
export const FEED_HELP = "Paste this link into any feed reader or email-digest app (many are free) to be notified when this layer changes.";

/** Escape text for HTML element content and quoted attribute values. */
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** "Doña Ana County" -> "dona-ana-county"; "Prince George's County" -> "prince-georges-county". */
export function slugify(full) {
  return String(full)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Slug per county FIPS, unique within each state. Slugs come from the full Census name, so
 * Virginia's "Richmond city" and "Richmond County" are already distinct; any remaining clash
 * (none today) gets "-<fips>" appended on the later FIPS, so existing URLs never change meaning.
 * @param {{fips:string, full:string, st:string}[]} counties
 * @returns {Map<string, string>}
 */
export function assignSlugs(counties) {
  const out = new Map();
  const used = new Set();
  for (const c of [...counties].sort((a, b) => a.fips.localeCompare(b.fips))) {
    let slug = slugify(c.full) || c.fips;
    if (used.has(`${c.st}/${slug}`)) slug = `${slug}-${c.fips}`;
    used.add(`${c.st}/${slug}`);
    out.set(c.fips, slug);
  }
  return out;
}

/** Site base URL (no trailing slash) from site.config.ts `url`, else SITE_URL; undefined if neither. */
export function siteBaseUrl(site, env = process.env) {
  const u = (site.url || env.SITE_URL || "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^/\s]+/.test(u) ? u : undefined;
}

/** Layer ids this site shows that are published in the manifest, in the site's order. */
export const builtLayers = (site, manifest) => site.layers.filter((id) => manifest.layers[id]);

/** Layer the "Open on the map" link selects: the site default if built, else its first built layer. */
export const mapLayerFor = (site, ids) => (site.defaultLayer && ids.includes(site.defaultLayer) ? site.defaultLayer : ids[0]);

/** "?layer=x&county=fips" link to the app, relative to a page `depth` folders below the root. */
export function mapHref(depth, layer, fips) {
  const q = new URLSearchParams();
  if (layer) q.set("layer", layer);
  if (fips) q.set("county", fips);
  const s = q.toString();
  return `${"../".repeat(depth)}${s ? "?" + s : ""}`;
}

/**
 * One layer's status for one county. "nodata" when the layer has no record (or an unknown code):
 * never "none" — no record means we don't know.
 * @param {import("../../packages/core/src/layers/contract").LayerFile} data
 */
export function statusFor(data, fips) {
  const rec = data.counties[fips];
  const cat = rec && data.categories.find((c) => c.code === rec.code);
  if (!rec || !cat) return { kind: "nodata" };
  return { kind: "data", rec, cat, src: data.sources[rec.source] };
}

/** One-line plain-text status, e.g. "Present (official)" or "No data". */
export function statusText(st) {
  return st.kind === "data" ? `${st.cat.label} (${CONFIDENCE_LABEL[st.rec.confidence].short.toLowerCase()})` : "No data";
}

/** Lower-case a title's first letter for use mid-sentence, unless it starts a proper name ("New World …"). */
export function inSentence(title) {
  const words = title.split(" ");
  if (words.length > 1 && /^[A-Z]/.test(words[1])) return title;
  if (/^[A-Z]{2,}/.test(title)) return title;
  return title.charAt(0).toLowerCase() + title.slice(1);
}

/** "Feral hogs, drought & screwworm" from layer titles (first 3; "and more" after that). */
export function topicList(titles) {
  if (titles.length === 0) return "Wildlife and land risk";
  const t = titles.slice(0, 3).map((x, i) => (i === 0 ? x : inSentence(x)));
  if (titles.length > 3) return `${t.join(", ")} and more`;
  return t.length === 1 ? t[0] : `${t.slice(0, -1).join(", ")} & ${t[t.length - 1]}`;
}

const HEX = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;
const swatchColor = (c) => (HEX.test(c) ? c : "var(--neutral)");

function styles(site) {
  const p = HEX.test(site.theme.primary) ? site.theme.primary : "#1f6f5c";
  const pd = site.theme.primaryDark && HEX.test(site.theme.primaryDark) ? site.theme.primaryDark : "#8ab4f8";
  const dark = `--bg:#121416;--fg:#eceff1;--muted:#b4bcc2;--line:#3a4147;--card:#1b1f23;--neutral:#5f666c;--link:${pd};--ink:rgba(255,255,255,.6)`;
  return `<style>
:root{color-scheme:light dark;--primary:${p};--bg:#fff;--fg:#1a1c1e;--muted:#4f5459;--line:#d5d9dc;--card:#f6f7f8;--neutral:#c9ced2;--link:${p};--ink:rgba(0,0,0,.55)}
@media (prefers-color-scheme:dark){:root{${dark}}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--link)}
a:focus-visible{outline:3px solid var(--link);outline-offset:2px}
.top{background:var(--primary);color:#fff;padding:12px 16px}
.top a{color:#fff;font-weight:700;text-decoration:none;font-size:1.05rem}
.top a:focus-visible{outline-color:#fff}
main{max-width:760px;margin:0 auto;padding:12px 16px 32px}
.crumbs ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px;font-size:.9rem;color:var(--muted)}
.crumbs li+li::before{content:"›";margin-right:4px}
h1{font-size:1.75rem;line-height:1.2;margin:12px 0 4px}
h2{font-size:1.2rem;margin:28px 0 8px}
h3{font-size:1.05rem;margin:0 0 4px}
.lede{color:var(--muted);margin:0 0 16px}
.cta{display:inline-block;background:var(--primary);color:#fff;font-weight:700;font-size:1.1rem;padding:14px 22px;border-radius:10px;text-decoration:none;margin:4px 0 8px}
.cta:hover{filter:brightness(1.1)}
.cta:focus-visible{outline:3px solid var(--fg)}
ul.layers,ul.links,ul.list{list-style:none;margin:0;padding:0}
ul.layers li{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:0 0 10px}
.status{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}
.sw{display:inline-block;width:20px;height:20px;border-radius:4px;border:1px solid var(--line);flex:none}
.p-hatch{background-image:repeating-linear-gradient(45deg,var(--ink) 0 1.5px,transparent 1.5px 5px),repeating-linear-gradient(-45deg,var(--ink) 0 1.5px,transparent 1.5px 5px)}
.c-regional{background-image:repeating-linear-gradient(45deg,var(--ink) 0 1.5px,transparent 1.5px 5px)}
.c-state{background-image:radial-gradient(var(--ink) 1.3px,transparent 1.5px),linear-gradient(rgba(255,255,255,.4),rgba(255,255,255,.4));background-size:5px 5px,auto}
.badge{font-size:.8rem;border:1px solid var(--line);border-radius:999px;padding:1px 8px;color:var(--muted)}
.note,.meta{margin:6px 0 0;font-size:.92rem;color:var(--muted)}
.warn{margin:6px 0 0;font-size:.92rem;border-left:4px solid #b26a00;padding-left:8px}
ul.links li{margin:0 0 10px}
ul.links p{margin:2px 0 0;font-size:.9rem;color:var(--muted)}
ul.list li{padding:6px 0;border-bottom:1px solid var(--line)}
ul.list .s{color:var(--muted);font-size:.9rem}
.cols{columns:2 220px;column-gap:24px}
.cols li{break-inside:avoid}
footer{border-top:1px solid var(--line);margin-top:32px;padding-top:12px;font-size:.88rem;color:var(--muted)}
footer p{margin:0 0 8px}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
</style>`;
}

/** Shared <head>. `depth` = folders below the site root (for relative icon/og paths). */
function head({ site, title, description, depth, path, baseUrl, ogImage, ogAlt }) {
  const up = "../".repeat(depth);
  const canonical = baseUrl ? `${baseUrl}/${path}` : undefined;
  const img = ogImage ? (baseUrl ? `${baseUrl}/${ogImage}` : `${up}${ogImage}`) : undefined;
  const icon = site.theme.logo ? `<link rel="icon" href="${esc(up + site.theme.logo)}" type="image/svg+xml">` : "";
  return [
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    canonical && `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta name="theme-color" content="${esc(site.theme.primary)}">`,
    icon,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(site.name)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    canonical && `<meta property="og:url" content="${esc(canonical)}">`,
    img && `<meta property="og:image" content="${esc(img)}">`,
    img && `<meta property="og:image:width" content="1200">`,
    img && `<meta property="og:image:height" content="630">`,
    img && ogAlt && `<meta property="og:image:alt" content="${esc(ogAlt)}">`,
    `<meta name="twitter:card" content="${img ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    img && `<meta name="twitter:image" content="${esc(img)}">`,
    styles(site),
  ]
    .filter(Boolean)
    .join("\n");
}

const doc = (headHtml, body) => `<!doctype html>\n<html lang="en">\n<head>\n${headHtml}\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

const topBar = (site, depth) => `<header class="top"><a href="${"../".repeat(depth) || "./"}">${esc(site.name)}</a></header>`;

function crumbs(items) {
  const li = items.map((it, i) =>
    i === items.length - 1 ? `<li aria-current="page">${esc(it.label)}</li>` : `<li><a href="${esc(it.href)}">${esc(it.label)}</a></li>`
  );
  return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${li.join("")}</ol></nav>`;
}

function footer(site, sources) {
  const credit = sources.length
    ? `<p>Data sources: ${sources.map((s) => (s.url ? `<a href="${esc(s.url)}">${esc(s.title)}</a>` : esc(s.title))).join("; ")}.</p>`
    : "";
  return `<footer>
<p>${esc(site.disclaimer)}</p>
${credit}<p>Compiled data licensed <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; please credit the original agencies listed for each layer. Statuses carry a source, a date and a confidence level: <strong>Official</strong> = agency county list, <strong>Regional</strong> = agency describes a region and we assigned counties, <strong>Statewide</strong> = one status for the whole state. "No data" means we have no record for this county; it does not mean absent.</p>
</footer>`;
}

/**
 * HTML for one county page.
 * @param {object} o
 * @param {import("../../packages/core/src/types").SiteConfig} o.site
 * @param {{fips:string,name:string,full:string,st:string,state:string}} o.county
 * @param {{id:string, data:any, legendNote?:string}[]} o.layers  layers the site shows, in order
 * @param {{id:string,label:string,description?:any,url:(c:any)=>string|null}[]} o.links
 * @param {string} o.slug
 * @param {string} [o.mapLayer]
 * @param {string} [o.baseUrl]
 * @param {boolean} [o.ogImages]
 * @param {Date} [o.now]  for the "may be out of date" check
 * @param {Set<string>} [o.feedIds]  layers with an RSS feed (/feeds/<id>/<st>.xml): adds a "Follow changes" line
 */
/**
 * "Licences in <state>" section from packages/layers/src/state-licenses.json (one state entry).
 * Every line links to the agency page it came from; returns "" when there is no entry.
 */
export function renderLicenses(lic, stateName) {
  if (!lic) return "";
  const src = (u) => (u ? ` <a href="${esc(u)}" rel="noopener">Source</a>` : "");
  const need = (n, what) =>
    !n || n.required === null ? "" : n.required ? `${what} licence: required${n.minAge ? ` from age ${n.minAge}` : ""}` : `${what} licence: not required for residents`;
  const items = [];
  for (const [n, what] of [[lic.hunting, "Hunting"], [lic.fishing, "Fishing"]]) {
    if (n) items.push(`<li><strong>${esc(need(n, what))}</strong><br>${esc(n.summary)}${src(n.source)}</li>`);
  }
  if (lic.hunterEd) items.push(`<li><strong>Hunter education</strong><br>${esc(lic.hunterEd.summary)}${src(lic.hunterEd.source)}</li>`);
  if (lic.licenseYear) items.push(`<li><strong>Licence year</strong><br>${esc(lic.licenseYear.text)}${src(lic.licenseYear.source)}</li>`);
  for (const e of lic.exemptions ?? []) items.push(`<li>${esc(e.text)}${src(e.source)}</li>`);
  if (lic.freeFishingDays) items.push(`<li><strong>Free fishing days:</strong> ${esc(lic.freeFishingDays.text)}${src(lic.freeFishingDays.source)}</li>`);
  if (!items.length && !lic.buy) return "";
  return [
    `<section aria-labelledby="h-lic"><h2 id="h-lic">Licences in ${esc(stateName)}</h2>`,
    `<ul class="links">${items.join("\n")}</ul>`,
    lic.buy ? `<p><a class="cta" href="${esc(lic.buy.url)}" rel="noopener">Buy a licence online</a></p>` : "",
    `<p class="meta">From ${esc(lic.agency)}'s website, checked ${esc(formatDate(lic.checked))}. Residents; rules change each licence year. Not legal advice: confirm with the agency.</p>`,
    `</section>`,
  ].join("\n");
}

export function renderCountyPage({ site, county, layers, links, slug, mapLayer, baseUrl, ogImages = true, now = new Date(), licenses = null, feedIds = new Set() }) {
  const st = county.st.toLowerCase();
  const where = `${county.full}, ${county.state}`;
  const title = `${topicList(layers.map((l) => l.data.title))} in ${where} | ${site.name}`;
  const statuses = layers.map((l) => ({ l, s: statusFor(l.data, county.fips) }));
  const description = `${where}: ${statuses.map(({ l, s }) => `${l.data.title}: ${statusText(s)}`).join("; ") || "county map"}. Free county map with sources and dates.`;

  const used = new Map();
  const rows = statuses.map(({ l, s }) => {
    const d = l.data;
    const parts = [`<li id="${esc(l.id)}">`, `<h3>${esc(d.title)}</h3>`];
    if (s.kind === "nodata") {
      parts.push(`<p class="status"><span class="sw" aria-hidden="true"></span><strong>No data</strong></p>`);
      if (d.coverageNote) parts.push(`<p class="note">${esc(d.coverageNote)}</p>`);
      parts.push(`<p class="meta">Layer as of <time datetime="${esc(d.asOf)}">${esc(formatDate(d.asOf))}</time></p>`);
    } else {
      const conf = CONFIDENCE_LABEL[s.rec.confidence];
      const cls = ["sw", s.cat.pattern === "hatch" ? "p-hatch" : "", s.rec.confidence !== "official" ? `c-${s.rec.confidence}` : ""].filter(Boolean).join(" ");
      parts.push(
        `<p class="status"><span class="${cls}" style="background-color:${esc(swatchColor(s.cat.color))}" aria-hidden="true"></span><strong>${esc(s.cat.label)}</strong> <span class="badge" title="${esc(conf.long)}">${esc(conf.short)}<span class="vh">: ${esc(conf.long)}</span></span></p>`
      );
      if (s.rec.note) parts.push(`<p class="note">${esc(s.rec.note)}</p>`);
      const src = s.src ? `Source: <a href="${esc(s.src.url)}">${esc(s.src.title)}</a>` : "Source not listed";
      if (s.src) used.set(`${s.src.title}\u0000${s.src.url}`, s.src);
      parts.push(
        `<p class="meta">${src} · updated <time datetime="${esc(s.rec.updated)}">${esc(formatDate(s.rec.updated))}</time> · layer as of <time datetime="${esc(d.asOf)}">${esc(formatDate(d.asOf))}</time></p>`
      );
    }
    if (l.legendNote) parts.push(`<p class="note">${esc(l.legendNote)}</p>`);
    if (isStale(d.asOf, d.refresh, now)) parts.push(`<p class="warn">This layer may be out of date: it is refreshed ${esc(d.refresh)} and was last updated ${esc(formatDate(d.asOf))}.</p>`);
    if (feedIds.has(l.id)) {
      parts.push(
        `<p class="meta"><a href="${esc(`../../../feeds/${l.id}/${st}.xml`)}" type="application/rss+xml" title="${esc(FEED_HELP)}">Follow changes in ${esc(county.state)}</a> (RSS feed)</p>`
      );
    }
    parts.push(`</li>`);
    return parts.join("\n");
  });

  const linkItems = links.flatMap((l) => {
    const href = l.url(county);
    if (!href) return [];
    const desc = typeof l.description === "function" ? l.description(county) : l.description;
    return [`<li><a href="${esc(href)}">${esc(l.label)}</a>${desc ? `<p>${esc(desc)}</p>` : ""}</li>`];
  });

  const body = [
    topBar(site, 3),
    `<main>`,
    crumbs([
      { label: "Home", href: "../../../" },
      { label: "All states", href: "../../" },
      { label: county.state, href: "../" },
      { label: county.full },
    ]),
    `<h1>${esc(where)}</h1>`,
    `<p class="lede">What public agency data says about ${esc(county.full)}, layer by layer, with the source, date and confidence of each status.</p>`,
    `<p><a class="cta" href="${esc(mapHref(3, mapLayer, county.fips))}">Open this county on the map</a></p>`,
    `<section aria-labelledby="h-layers"><h2 id="h-layers">Status by layer</h2>`,
    rows.length ? `<ul class="layers">\n${rows.join("\n")}\n</ul>` : `<p>No data layers are published for this site yet.</p>`,
    layers.some((l) => feedIds.has(l.id)) ? `<p class="meta">"Follow changes" links are RSS feeds. ${esc(FEED_HELP)}</p>` : "",
    `</section>`,
    renderLicenses(licenses, county.state),
    linkItems.length ? `<section aria-labelledby="h-links"><h2 id="h-links">Links</h2>\n<ul class="links">${linkItems.join("\n")}</ul>\n</section>` : "",
    `<p><a href="../">Other counties in ${esc(county.state)}</a></p>`,
    footer(site, [...used.values()]),
    `</main>`,
  ].filter(Boolean);

  return doc(
    head({ site, title, description, depth: 3, path: `county/${st}/${slug}/`, baseUrl, ogImage: ogImages ? `og/${county.fips}.png` : undefined, ogAlt: `${where}: status summary from ${site.name}` }),
    body.join("\n")
  );
}

/**
 * HTML for /county/<st>/: every county in the state, with the map layer's status.
 * @param {{site:any, st:string, state:string, counties:{fips:string,full:string,slug:string}[], mainLayer?:{data:any}, baseUrl?:string, ogImages?:boolean}} o
 */
export function renderStatePage({ site, st, state, counties, mainLayer, layerTitles = [], baseUrl, ogImages = true }) {
  const title = `${state} counties: ${topicList(layerTitles)} | ${site.name}`;
  const description = `County-by-county ${topicList(layerTitles).toLowerCase()} for ${state}, from public agency data, with sources and dates.`;
  const items = counties.map((c) => {
    const s = mainLayer ? ` <span class="s">— ${esc(mainLayer.data.title)}: ${esc(statusText(statusFor(mainLayer.data, c.fips)))}</span>` : "";
    return `<li><a href="${esc(c.slug)}/">${esc(c.full)}</a>${s}</li>`;
  });
  const body = [
    topBar(site, 2),
    `<main>`,
    crumbs([{ label: "Home", href: "../../" }, { label: "All states", href: "../" }, { label: state }]),
    `<h1>${esc(state)} counties</h1>`,
    `<p class="lede">${counties.length} ${counties.length === 1 ? "county" : "counties"}. Pick one for its status on every layer, with sources and dates.</p>`,
    `<p><a class="cta" href="../../">Open the map</a></p>`,
    `<ul class="list">\n${items.join("\n")}\n</ul>`,
    footer(site, []),
    `</main>`,
  ];
  return doc(head({ site, title, description, depth: 2, path: `county/${st.toLowerCase()}/`, baseUrl, ogImage: ogImages ? "og/site.png" : undefined, ogAlt: site.name }), body.join("\n"));
}

/** HTML for /county/: every state. */
export function renderStatesIndex({ site, states, layerTitles = [], baseUrl, ogImages = true }) {
  const title = `County pages by state: ${topicList(layerTitles)} | ${site.name}`;
  const description = `${site.description ?? site.name} Browse every U.S. county by state.`;
  const items = states.map((s) => `<li><a href="${esc(s.st.toLowerCase())}/">${esc(s.state)}</a> <span class="s">(${s.count})</span></li>`);
  const body = [
    topBar(site, 1),
    `<main>`,
    crumbs([{ label: "Home", href: "../" }, { label: "All states" }]),
    `<h1>Counties by state</h1>`,
    `<p class="lede">Every U.S. county, with its status on each layer of this map.</p>`,
    `<p><a class="cta" href="../">Open the map</a></p>`,
    `<ul class="list cols">\n${items.join("\n")}\n</ul>`,
    footer(site, []),
    `</main>`,
  ];
  return doc(head({ site, title, description, depth: 1, path: "county/", baseUrl, ogImage: ogImages ? "og/site.png" : undefined, ogAlt: site.name }), body.join("\n"));
}

/** sitemap.xml for absolute `paths` ("" = home, "county/tx/" …). */
export function renderSitemap(baseUrl, paths, lastmod) {
  const lm = lastmod && /^\d{4}-\d{2}-\d{2}$/.test(lastmod) ? `<lastmod>${lastmod}</lastmod>` : "";
  const urls = paths.map((p) => `<url><loc>${esc(`${baseUrl}/${p}`)}</loc>${lm}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

/** robots.txt: allow everything except the data-review page; Sitemap line only with a known URL. */
export function renderRobots(baseUrl) {
  return ["User-agent: *", "Allow: /", "Disallow: /admin.html", ...(baseUrl ? ["", `Sitemap: ${baseUrl}/sitemap.xml`] : []), ""].join("\n");
}
