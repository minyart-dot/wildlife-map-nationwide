// Pure builders for the static RSS 2.0 feeds (used by scripts/county-pages.mjs and tests).
//
//   /feeds/all.xml          every layer this site shows
//   /feeds/<id>.xml         one layer, every change
//   /feeds/<id>/<st>.xml    one layer, only counties in one state (50 states + DC, lowercase st)
//
// Built from data/changes/<id>.json (written by pipeline/run.mjs). Static files, cached an hour;
// anyone can paste a feed URL into a feed reader or a free RSS-to-email app. No server, no email
// sending, no accounts. Output is deterministic: dates come from each entry's asOf (noon UTC).
import { FEED_HELP, formatDate } from "./county-pages.mjs";

export { FEED_HELP };

/** Escape text for XML element content and attribute values. */
export const xmlEsc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
/** Escape text going into the HTML of a description (which is then XML-escaped as a whole). */
const htmlEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const MAX_ALL_ITEMS = 100;

/** RFC 822 date for an asOf ("2026-11-25" -> "Wed, 25 Nov 2026 12:00:00 GMT"); noon UTC so it is the same day everywhere in the U.S. */
export function pubDate(asOf) {
  const [y, m = 1, d = 1] = String(asOf).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toUTCString();
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Feed items for one layer's change history. With `st`, only that state's counties; entries with
 * none there are left out, except the first ("Layer published") entry, which every feed carries.
 * @param {{id:string, title:string, changes:any[], sources?:Record<string,{title:string,url?:string}>}} layer
 * @param {{st?:string, state?:string, disclaimer?:string}} [o]
 */
export function feedItems(layer, { st, state, disclaimer } = {}) {
  const out = [];
  for (const e of layer.changes ?? []) {
    const items = st ? (e.items ?? []).filter((i) => i.st === st) : e.items ?? [];
    const asOf = formatDate(e.asOf);
    const total = (e.totals?.added ?? 0) + (e.totals?.removed ?? 0) + (e.totals?.changed ?? 0);
    const n = st ? items.length : total;
    if (st && !e.first && n === 0) continue;
    const where = st ? `${state} ` : "";
    let title;
    if (e.first && n === 0) title = `${layer.title}: layer published (as of ${asOf})`;
    else if (n === 0) title = `${layer.title}: updated, no county changes (as of ${asOf})`;
    else title = `${layer.title}: ${plural(n, `${where}county`, `${where}counties`)} changed (as of ${asOf})`;

    const html = [];
    if (e.first) html.push(`<p>Layer published on this map with ${htmlEsc(e.totals?.counties ?? 0)} counties. Later updates list each county that changed.</p>`);
    else if (n === 0) html.push(`<p>The data was refreshed (as of ${htmlEsc(asOf)}); no county's status changed.</p>`);
    if (items.length) html.push(`<ul>${items.map((i) => `<li>${htmlEsc(`${i.county}, ${i.st}: ${i.from} → ${i.to}`)}</li>`).join("")}</ul>`);
    if (e.truncated) html.push(`<p>${htmlEsc(`…and ${e.truncated} more ${e.truncated === 1 ? "county" : "counties"}${st ? " (some may be in this state)" : ""}. Open the map for the full picture.`)}</p>`);
    const src = Object.values(layer.sources ?? {});
    if (src.length) html.push(`<p>Source: ${src.map((s) => (s.url ? `<a href="${htmlEsc(s.url)}">${htmlEsc(s.title)}</a>` : htmlEsc(s.title))).join("; ")}.</p>`);
    html.push(`<p>${htmlEsc(disclaimer || "Informational only. Not legal advice: confirm with the agency before acting.")}</p>`);

    out.push({ id: layer.id, asOf: e.asOf, title, guid: `${layer.id}-${e.asOf}${st ? `-${st.toLowerCase()}` : ""}`, description: html.join("") });
  }
  return out;
}

/**
 * RSS 2.0 document. `link` is absolute when the site URL is known, else relative to the feed file.
 * @param {{title:string, link:string, description:string, self?:string, items:{title:string,guid:string,asOf:string,description:string,link?:string}[]}} o
 */
export function renderRss({ title, link, description, self, items }) {
  const last = items.map((i) => i.asOf).sort().at(-1);
  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">`,
    `<channel>`,
    `<title>${xmlEsc(title)}</title>`,
    `<link>${xmlEsc(link)}</link>`,
    `<description>${xmlEsc(description)}</description>`,
    `<language>en-us</language>`,
    self ? `<atom:link href="${xmlEsc(self)}" rel="self" type="application/rss+xml"/>` : "",
    last ? `<lastBuildDate>${pubDate(last)}</lastBuildDate>` : "",
    `<ttl>60</ttl>`,
    ...items.map((i) =>
      [
        `<item>`,
        `<title>${xmlEsc(i.title)}</title>`,
        `<link>${xmlEsc(i.link ?? link)}</link>`,
        `<guid isPermaLink="false">${xmlEsc(i.guid)}</guid>`,
        `<pubDate>${pubDate(i.asOf)}</pubDate>`,
        `<description>${xmlEsc(i.description)}</description>`,
        `</item>`,
      ].join("\n")
    ),
    `</channel>`,
    `</rss>`,
    ``,
  ];
  return lines.filter((l, i) => l !== "" || i === lines.length - 1).join("\n");
}

/**
 * Every feed file for one site: { "feeds/all.xml": xml, "feeds/<id>.xml": xml, "feeds/<id>/<st>.xml": xml }.
 * @param {object} o
 * @param {{name:string, disclaimer?:string}} o.site
 * @param {{id:string, title:string, changes:any[], sources?:any}[]} o.layers  layers this site shows that exist
 * @param {{st:string, state:string}[]} o.states   50 states + DC
 * @param {string} [o.baseUrl]  site URL without trailing slash; relative links when missing
 * @param {Set<string>} [o.statePages]  lowercase st values that have a /county/<st>/ page
 */
export function buildFeeds({ site, layers, states, baseUrl, statePages = new Set() }) {
  const files = {};
  // href from a feed file `depth` folders below the site root.
  const href = (depth, path) => (baseUrl ? `${baseUrl}/${path}` : `${"../".repeat(depth)}${path}`);
  const opts = { disclaimer: site.disclaimer };
  for (const l of layers) {
    const link = href(1, `?layer=${encodeURIComponent(l.id)}`);
    files[`feeds/${l.id}.xml`] = renderRss({
      title: `${l.title} updates · ${site.name}`,
      link,
      description: `Changes to the ${l.title} layer, county by county. ${FEED_HELP}`,
      self: baseUrl && `${baseUrl}/feeds/${l.id}.xml`,
      items: feedItems(l, opts),
    });
    for (const s of states) {
      const st = s.st.toLowerCase();
      const stLink = statePages.has(st) ? href(2, `county/${st}/`) : href(2, `?layer=${encodeURIComponent(l.id)}`);
      files[`feeds/${l.id}/${st}.xml`] = renderRss({
        title: `${l.title} updates in ${s.state} · ${site.name}`,
        link: stLink,
        description: `Changes to the ${l.title} layer for counties in ${s.state}. ${FEED_HELP}`,
        self: baseUrl && `${baseUrl}/feeds/${l.id}/${st}.xml`,
        items: feedItems(l, { ...opts, st: s.st, state: s.state }),
      });
    }
  }
  const all = layers
    .flatMap((l) => feedItems(l, opts).map((i) => ({ ...i, link: href(1, `?layer=${encodeURIComponent(l.id)}`) })))
    .sort((a, b) => b.asOf.localeCompare(a.asOf) || a.id.localeCompare(b.id))
    .slice(0, MAX_ALL_ITEMS);
  files["feeds/all.xml"] = renderRss({
    title: `${site.name} updates`,
    link: href(1, ""),
    description: `Changes to every layer on ${site.name}. ${FEED_HELP}`,
    self: baseUrl && `${baseUrl}/feeds/all.xml`,
    items: all,
  });
  return files;
}
