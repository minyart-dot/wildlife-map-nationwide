// Browser glue for the embed card and the report: resolve the place to a county and load just the
// files needed (manifest, the chosen layer files, and either the county index or one boundary
// tile). Every request is a static file on the same origin as the page (Cloudflare Pages).
import { PMTiles } from "pmtiles";
import { LAYERS } from "@wildlife/layers";
import { BOUNDARIES_FILE } from "../config";
import { countyFromRow, loadGeoIndex } from "../find/geoData";
import { pointToCounty } from "../find/pointToCounty";
import { loadLayer, loadManifest } from "../layers/data";
import type { LayerFile, Manifest } from "../layers/contract";
import type { CountyProps, SiteConfig } from "../types";
import type { CardParams } from "./params";
import { resolveRows, type StatusRow } from "./resolve";

/** The site's layers that exist in the registry, in the site's order. */
export const siteLayerIds = (site: SiteConfig) => site.layers.filter((id) => id in LAYERS);

export interface CardData {
  county: CountyProps | null;
  /** Why there's no county, for the page to show. */
  problem?: "no-place" | "unknown-county" | "outside" | "lookup-failed";
  manifest: Manifest | null;
  rows: StatusRow[];
}

async function findCounty(p: CardParams): Promise<Pick<CardData, "county" | "problem">> {
  try {
    if (p.lat !== undefined && p.lon !== undefined) {
      const tiles = new PMTiles(new URL(`tiles/${BOUNDARIES_FILE}`, document.baseURI).href);
      const county = await pointToCounty(tiles, p.lon, p.lat);
      return county ? { county } : { county: null, problem: "outside" };
    }
    if (p.county) {
      const idx = await loadGeoIndex();
      const row = idx.byFips.get(p.county);
      return row ? { county: countyFromRow(row, idx) } : { county: null, problem: "unknown-county" };
    }
    return { county: null, problem: "no-place" };
  } catch {
    return { county: null, problem: "lookup-failed" };
  }
}

export async function loadCardData(p: CardParams): Promise<CardData> {
  const [place, manifest] = await Promise.all([findCounty(p), loadManifest().catch(() => null)]);
  if (!place.county) return { ...place, manifest, rows: [] };
  const files: Record<string, LayerFile> = {};
  const errors: Record<string, unknown> = {};
  await Promise.all(
    p.layers.map(async (id) => {
      if (!manifest?.layers[id]) return;
      try {
        files[id] = await loadLayer(manifest, id);
      } catch (e) {
        errors[id] = e;
      }
    })
  );
  const legendNotes = Object.fromEntries(p.layers.map((id) => [id, LAYERS[id]?.legendNote]));
  // Without a manifest every row would read "not published"; mark them as load errors instead.
  if (!manifest) for (const id of p.layers) errors[id] = new Error("manifest");
  const rows = resolveRows(place.county.fips, p.layers, manifest, files, errors, { legendNotes });
  return { ...place, manifest, rows: manifest ? rows : rows.map((r) => ({ ...r, state: "error" as const })) };
}

export const PROBLEM_TEXT: Record<NonNullable<CardData["problem"]>, string> = {
  "no-place": "No county given. Add ?county=<5-digit FIPS> or ?lat=…&lon=… to the address.",
  "unknown-county": "That county code isn't one this map covers (the 50 states and DC).",
  outside: "This spot isn't inside a county this map covers (the 50 states and DC).",
  "lookup-failed": "Couldn't load the county boundaries. Check your connection and try again.",
};
