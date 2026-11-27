// Shareable links: the URL carries the active layer and either a pin (lat/lon) or a county.
//   ?layer=feral_hogs&lat=29.46234&lon=-98.52234
//   ?layer=feral_hogs&county=48029
// Read once on load; rewritten with replaceState as the user moves around (no page reloads).
export interface UrlState {
  layer?: string;
  lat?: number;
  lon?: number;
  label?: string;
  county?: string;
}

export function readUrl(search: string = location.search): UrlState {
  const p = new URLSearchParams(search);
  const num = (k: string) => {
    const raw = p.get(k)?.trim();
    const v = Number(raw);
    return raw && Number.isFinite(v) ? v : undefined; // "" would be Number("") === 0
  };
  const lat = num("lat"), lon = num("lon");
  const ok = lat !== undefined && lon !== undefined && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const county = p.get("county") ?? undefined;
  return {
    layer: p.get("layer") ?? undefined,
    lat: ok ? lat : undefined,
    lon: ok ? lon : undefined,
    label: p.get("label")?.slice(0, 80) || undefined,
    county: county && /^\d{5}$/.test(county) ? county : undefined,
  };
}

export function buildUrl(s: UrlState): string {
  const p = new URLSearchParams();
  if (s.layer) p.set("layer", s.layer);
  if (s.lat !== undefined && s.lon !== undefined) {
    p.set("lat", s.lat.toFixed(5));
    p.set("lon", s.lon.toFixed(5));
    if (s.label) p.set("label", s.label);
  } else if (s.county) p.set("county", s.county);
  const q = p.toString();
  return `${location.origin}${location.pathname}${q ? "?" + q : ""}`;
}

export function writeUrl(s: UrlState) {
  const url = buildUrl(s);
  if (url !== location.href) history.replaceState(null, "", url);
}

/** Native share sheet on phones; clipboard elsewhere. Returns what happened, for a short message. */
export async function shareLink(url: string, title: string): Promise<"shared" | "copied" | "manual"> {
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return "shared";
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return "shared"; // user closed the share sheet
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    window.prompt("Copy this link:", url);
    return "manual";
  }
}

export const fmtCoord = (lat: number, lon: number) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
