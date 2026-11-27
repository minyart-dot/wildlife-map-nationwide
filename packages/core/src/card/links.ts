// URLs between the map, the embed card and the printable report. All relative to the site's
// base URL (the folder that holds index.html), so they work on any domain or Pages preview.
export type CardTarget = { county: string } | { lat: number; lon: number; label?: string };

const FIPS = /^\d{5}$/;

function withTarget(url: URL, t: CardTarget): URL {
  if ("county" in t) {
    if (FIPS.test(t.county)) url.searchParams.set("county", t.county);
  } else {
    url.searchParams.set("lat", t.lat.toFixed(5));
    url.searchParams.set("lon", t.lon.toFixed(5));
    if (t.label) url.searchParams.set("label", t.label.slice(0, 80));
  }
  return url;
}

/** Full map, opened on a county or a pin (same parameters as the map's share links). */
export const mapUrl = (base: string, t: CardTarget) => withTarget(new URL("./", base), t).href;
export const embedUrl = (base: string, fips: string) => withTarget(new URL("embed.html", base), { county: fips }).href;
export const reportUrl = (base: string, t: CardTarget) => withTarget(new URL("report.html", base), t).href;

const attr = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The <iframe> snippet another site pastes to show this county's card. */
export function embedSnippet(base: string, fips: string, placeName?: string): string {
  const title = placeName ? `County risk card: ${placeName}` : "County risk card";
  return `<iframe src="${attr(embedUrl(base, fips))}" width="360" height="420" loading="lazy" title="${attr(title)}" style="border:0;max-width:100%"></iframe>`;
}
