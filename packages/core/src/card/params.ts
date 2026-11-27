// URL parameters for the embed card (embed.html) and the printable report (report.html).
//   ?county=48029                     a county (5-digit FIPS)
//   ?lat=29.42&lon=-98.49[&label=]    a point; the county is found from the boundary tiles
//   &layers=feral_hogs,drought        optional: which of the site's layers to show (default: all)
//   &theme=light|dark|auto            optional (embed): color theme (default: auto)
// Same county/lat/lon/label rules as the map's share links (find/url.ts): bad values are ignored.
import { readUrl } from "../find/url";

export type CardTheme = "light" | "dark" | "auto";

export interface CardParams {
  county?: string;
  lat?: number;
  lon?: number;
  label?: string;
  /** Layer ids to show, in display order: always a subset of the site's layers. */
  layers: string[];
  theme: CardTheme;
}

/**
 * @param search    location.search
 * @param available the site's layers that exist (display order); `layers=` picks from these only
 */
export function parseCardParams(search: string, available: string[]): CardParams {
  const u = readUrl(search);
  const p = new URLSearchParams(search);
  const asked = (p.get("layers") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((id, i, all) => id && available.includes(id) && all.indexOf(id) === i);
  const theme = p.get("theme");
  const hasPoint = u.lat !== undefined && u.lon !== undefined;
  return {
    county: u.county,
    lat: hasPoint ? u.lat : undefined,
    lon: hasPoint ? u.lon : undefined,
    label: hasPoint ? u.label : undefined,
    layers: asked.length ? asked : available,
    theme: theme === "light" || theme === "dark" ? theme : "auto",
  };
}
