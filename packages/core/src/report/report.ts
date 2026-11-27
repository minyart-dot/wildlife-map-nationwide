// Printable county risk report (report.html?county=48029, or ?lat=&lon=&label= for a pin).
// One US Letter page, black-and-white safe (labels and patterns, never color alone). The browser
// prints it or saves it as PDF (window.print()); no PDF library, no server.
import "../layers/swatch.css";
import "./report.css";
import { linksFor } from "@wildlife/layers";
import type { SiteConfig } from "../types";
import { loadCardData, PROBLEM_TEXT, siteLayerIds } from "../card/load";
import { parseCardParams } from "../card/params";
import { mapUrl, type CardTarget } from "../card/links";
import { badgeHtml, dateHtml, esc, safeUrl, swatchHtml } from "../card/html";
import type { StatusRow } from "../card/resolve";
import { fmtCoord } from "../find/url";
import { BOUNDARIES_ATTRIBUTION } from "../config";

const urlHtml = (u: string | undefined) => {
  const s = safeUrl(u);
  return s ? `<a href="${esc(s)}" class="rp-url">${esc(s)}</a>` : "";
};

function rowHtml(r: StatusRow): string {
  let status: string;
  let details = "";
  if (r.state === "status") {
    status = `${swatchHtml(r, "light")} <strong>${esc(r.category!.label)}</strong><br>${badgeHtml(r)} <span class="rp-conf">${esc(r.confidence!.long)}</span>`;
    const src = r.source;
    details = [
      r.record!.note ? `<div>${esc(r.record!.note)}</div>` : "",
      `<div><span class="rp-k">Source:</span> ${src ? `${esc(src.title)} ${urlHtml(src.url)}` : "Source not listed"}` +
        ` · <span class="rp-k">Status updated:</span> ${dateHtml(r.record!.updated)}</div>`,
    ].join("");
  } else {
    status = `${swatchHtml(r, "light")} <strong>${r.state === "error" ? "Couldn't load" : "No data"}</strong>`;
    details =
      r.state === "nodata"
        ? `<div>No status for this county in this layer${r.coverageNote ? `. ${esc(r.coverageNote)}` : "."}</div>`
        : r.state === "unpublished"
          ? "<div>Layer not published yet.</div>"
          : "<div>The data file couldn't be loaded. Try again before printing.</div>";
  }
  if (r.legendNote) details += `<div class="rp-k">${esc(r.legendNote)}</div>`;
  const asOf = r.asOf ? `<div class="rp-asof">As of ${dateHtml(r.asOf)}${r.stale ? ` <strong class="rp-stale">(update overdue)</strong>` : ""}</div>` : "";
  return `<tr><th scope="row">${esc(r.title)}${asOf}</th><td class="rp-status">${status}</td><td class="rp-details">${details}</td></tr>`;
}

export async function renderReport(site: SiteConfig, root: HTMLElement) {
  const p = parseCardParams(location.search, siteLayerIds(site));
  const base = new URL("./", location.href).href;
  const point = p.lat !== undefined && p.lon !== undefined ? { lat: p.lat, lon: p.lon, label: p.label } : undefined;
  const data = await loadCardData(p);
  const c = data.county;
  const generated = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const target: CardTarget | null = point ?? (c ? { county: c.fips } : null);
  const online = target ? mapUrl(base, target) : base;
  const logo = site.theme.logo ? `<img class="rp-logo" src="${esc(site.theme.logo)}" alt="" width="32" height="32">` : "";

  const toolbar = `<div class="rp-toolbar">
      <button type="button" id="rp-print" class="rp-btn"${c ? "" : " disabled"}>Print / Save as PDF</button>
      <a href="${esc(online)}">Open the map</a>
    </div>`;
  const head = `<header class="rp-head">
      <div class="rp-brand">${logo}<span>${esc(site.name)}</span><span class="rp-gen">County risk report · generated ${esc(generated)}</span></div>
      <h1>${c ? `${esc(c.full)}, ${esc(c.state)}` : "County risk report"}</h1>
      ${c ? `<p class="rp-sub">County FIPS ${esc(c.fips)}${point ? ` · ${point.label ? `${esc(point.label)}: ` : "Pin: "}${esc(fmtCoord(point.lat, point.lon))} (lat, lon)` : ""}</p>` : ""}
    </header>`;

  if (!c) {
    root.innerHTML = `${toolbar}${head}<p class="rp-problem">${esc(PROBLEM_TEXT[data.problem ?? "no-place"])}</p>`;
    return;
  }
  document.title = `${c.full}, ${c.st} risk report · ${site.name}`;

  const links = linksFor(site.links).flatMap((l) => {
    const href = safeUrl(l.url(c) ?? undefined);
    return href ? [`<li><strong>${esc(l.label)}</strong> ${urlHtml(href)}</li>`] : [];
  });

  root.innerHTML = `${toolbar}${head}
    <table class="rp-table">
      <thead><tr><th scope="col">Layer</th><th scope="col">Status and confidence</th><th scope="col">Details and source</th></tr></thead>
      <tbody>${data.rows.map(rowHtml).join("")}</tbody>
    </table>
    <p class="rp-legend"><span class="wm-swatch wm-pat-hatch" aria-hidden="true"></span> diagonal lines = <strong>Regional</strong> (agency describes a region; counties assigned by us) ·
      <span class="wm-swatch wm-pat-dots wm-swatch-light" aria-hidden="true"></span> dots = <strong>Statewide</strong> (one status for the whole state) ·
      plain = <strong>Official</strong> (agency county list) · dashed = No data. "No data" means no source covers this county; it does not mean "none".</p>
    ${links.length ? `<section class="rp-links"><h2>Links</h2><ul>${links.join("")}</ul></section>` : ""}
    <footer class="rp-foot">
      <p><strong>${esc(site.disclaimer)}</strong></p>
      <p>Compiled data: CC BY 4.0, ${esc(site.name)}, from the agencies listed as sources above (U.S. government data is public domain).
        County boundaries: ${BOUNDARIES_ATTRIBUTION.replace(/<[^>]+>/g, "")}. Statuses can change; check the source before acting.</p>
      <p>View online: ${urlHtml(online)}</p>
    </footer>`;
  document.getElementById("rp-print")?.addEventListener("click", () => window.print());
}
