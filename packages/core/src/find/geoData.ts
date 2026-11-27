// Static find-a-place data: states/counties with bounding boxes, plus towns and ZIP points split
// into small chunks. Everything is a static file on the same origin; nothing calls a geocoder.
import { GEO_BASE } from "../config";
import type { CountyProps } from "../types";

export type BBox = [number, number, number, number]; // west, south, east, north
export type StateRow = [st: string, name: string, fips: string, w: number, s: number, e: number, n: number];
export type CountyRow = [fips: string, name: string, full: string, st: string, w: number, s: number, e: number, n: number];
/** name, state, lat, lon, county FIPS (null if outside every county), kind (0 incorporated, 1 CDP), land area sq mi */
export type PlaceRow = [name: string, st: string, lat: number, lon: number, fips: string | null, kind: 0 | 1, area?: number];
export type ZipRow = [zip: string, lat: number, lon: number, fips: string | null];

export interface GeoIndex {
  states: StateRow[];
  counties: CountyRow[];
  byFips: Map<string, CountyRow>;
  stateName: Map<string, string>;
}

const cache = new Map<string, Promise<unknown>>();
function getJson<T>(path: string): Promise<T> {
  let p = cache.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(new URL(path, GEO_BASE)).then((r) => {
      if (r.status === 404) return null as T; // e.g. no towns start with "x" in a chunk
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
      return r.json() as Promise<T>;
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p;
}

let indexPromise: Promise<GeoIndex> | null = null;
export function loadGeoIndex(): Promise<GeoIndex> {
  if (!indexPromise) {
    indexPromise = getJson<{ states: StateRow[]; counties: CountyRow[] }>("counties.json").then((j) => ({
      states: j.states,
      counties: j.counties,
      byFips: new Map(j.counties.map((c) => [c[0], c])),
      stateName: new Map(j.states.map((s) => [s[0], s[1]])),
    }));
    indexPromise.catch(() => (indexPromise = null));
  }
  return indexPromise;
}

/** Chunk key for a place name. Must match placeKey() in scripts/fetch-tiles.mjs. */
export function placeKey(name: string): string {
  const c = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()[0] ?? "";
  return c >= "a" && c <= "z" ? c : "0";
}

export async function loadPlaces(key: string): Promise<PlaceRow[]> {
  return (await getJson<{ places: PlaceRow[] } | null>(`places/${key}.json`))?.places ?? [];
}

export async function loadZips(prefix2: string): Promise<ZipRow[]> {
  return (await getJson<{ zips: ZipRow[] } | null>(`zips/${prefix2}.json`))?.zips ?? [];
}

export function countyFromRow(row: CountyRow, idx: GeoIndex): CountyProps {
  return { fips: row[0], name: row[1], full: row[2], st: row[3], state: idx.stateName.get(row[3]) ?? row[3] };
}

export const bboxOf = (row: CountyRow | StateRow): BBox =>
  row.length === 8 ? [row[4], row[5], row[6], row[7]] : [row[3], row[4], row[5], row[6]] as BBox;
