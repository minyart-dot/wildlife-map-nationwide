// Embeddable county risk card (embed.html). Other sites frame it:
//   <iframe src="https://<site>/embed.html?county=48029" width="360" height="420" loading="lazy" title="County risk card">
// Plain TypeScript, no map library and no React: it fetches only the manifest, the chosen layer
// files and the county index (or, for ?lat=&lon=, one boundary tile). All static files.
import "../layers/swatch.css";
import "./embed.css";
import type { SiteConfig } from "../types";
import { loadCardData, PROBLEM_TEXT, siteLayerIds, type CardData } from "../card/load";
import { parseCardParams } from "../card/params";
import { mapUrl } from "../card/links";
import { badgeHtml, dateHtml, esc, resolveScheme, swatchHtml } from "../card/html";
import type { StatusRow } from "../card/resolve";
import type { Scheme } from "../layers/paint";

function rowHtml(r: StatusRow, scheme: Scheme): string {
  let status: string;
  if (r.state === "status") status = `<strong>${esc(r.category!.label)}</strong> ${badgeHtml(r)}`;
  else if (r.state === "error") status = `<span>Couldn't load</span>`;
  else status = `<span>No data</span>`;
  const extra = r.state === "nodata" && r.coverageNote ? r.coverageNote : r.state === "unpublished" ? "Layer not published yet." : r.legendNote;
  const asOf = r.asOf ? `<span class="em-asof${r.stale ? " em-stale" : ""}">as of ${dateHtml(r.asOf)}${r.stale ? " · update overdue" : ""}</span>` : "";
  return `<li class="em-row">
    ${swatchHtml(r, scheme)}
    <div class="em-row-body">
      <div class="em-row-top"><span class="em-layer">${esc(r.title)}</span>${asOf}</div>
      <div class="em-status">${status}</div>
      ${extra ? `<div class="em-note" title="${esc(extra)}">${esc(extra)}</div>` : ""}
    </div>
  </li>`;
}

function render(root: HTMLElement, site: SiteConfig, d: CardData, scheme: Scheme, base: string, point?: { lat: number; lon: number }) {
  const credit = `<p class="em-credit">Powered by <a href="${esc(new URL("./", base).href)}" target="_blank" rel="noopener">${esc(site.name)}</a>.
    Data: CC BY 4.0, compiled from U.S. agency sources. Informational only.</p>`;
  if (!d.county) {
    const href = point ? mapUrl(base, point) : new URL("./", base).href;
    root.innerHTML = `<p class="em-problem">${esc(PROBLEM_TEXT[d.problem ?? "no-place"])}</p>
      <footer class="em-foot"><a class="em-cta" href="${esc(href)}" target="_blank" rel="noopener">Open the map</a>${credit}</footer>`;
    return;
  }
  const c = d.county;
  document.title = `${c.full}, ${c.st} · ${site.name}`;
  root.innerHTML = `<header class="em-head">
      <h1 class="em-place">${esc(c.full)}</h1>
      <p class="em-sub">${esc(c.state)} · county risk card</p>
    </header>
    ${d.rows.length ? `<ul class="em-rows">${d.rows.map((r) => rowHtml(r, scheme)).join("")}</ul>` : `<p class="em-problem">No layers to show.</p>`}
    <footer class="em-foot">
      <a class="em-cta" href="${esc(mapUrl(base, { county: c.fips }))}" target="_blank" rel="noopener">View on map<span class="em-vh"> (opens in a new tab)</span></a>
      ${credit}
    </footer>`;
}

export async function renderEmbed(site: SiteConfig, root: HTMLElement) {
  const p = parseCardParams(location.search, siteLayerIds(site));
  if (p.theme !== "auto") document.documentElement.dataset.theme = p.theme;
  const base = new URL("./", location.href).href;
  const point = p.lat !== undefined && p.lon !== undefined ? { lat: p.lat, lon: p.lon } : undefined;
  const data = await loadCardData(p);
  const draw = () => render(root, site, data, resolveScheme(p.theme), base, point);
  draw();
  root.setAttribute("aria-busy", "false");
  if (p.theme === "auto") matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", draw);
}
