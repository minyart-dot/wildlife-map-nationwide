// Point → county without MapLibre. Reads the one boundary tile that contains the point straight
// from the static PMTiles file (an HTTP range request on the same origin), decodes its `counties`
// layer and runs point-in-polygon on the decoded rings. Used by the embed card and the printable
// report, which must stay small (no map library). No geocoder, no server.
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type { CountyProps } from "../types";

/** The part of a `pmtiles` PMTiles object this module uses (lets tests pass a fake). */
export interface TileSource {
  getHeader(): Promise<{ minZoom: number; maxZoom: number }>;
  getZxy(z: number, x: number, y: number): Promise<{ data: ArrayBuffer } | undefined>;
}

/** Highest zoom we read: z10 is ~10 m precision, far finer than the 1:500k source. */
export const MAX_LOOKUP_ZOOM = 10;
/** Lowest zoom worth reading (z8 is still ~40 m at 4096 extent). */
export const MIN_LOOKUP_ZOOM = 8;
const MAX_LAT = 85.0511287798;

/** Fractional Web Mercator tile coordinates of a point at zoom z (null outside the projection). */
export function tileCoords(lon: number, lat: number, z: number): { x: number; y: number } | null {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > MAX_LAT || Math.abs(lon) > 180) return null;
  const n = 2 ** z;
  const rad = (lat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  // lon = 180 would land on tile n; keep it in the last tile.
  return { x: Math.min(x, n - 1e-9), y: Math.min(Math.max(y, 0), n - 1e-9) };
}

type Ring = { x: number; y: number }[];

/** Even-odd ray casting over every ring of a feature: handles holes and multipolygons. */
export function insideRings(px: number, py: number, rings: Ring[]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

function toCounty(p: Record<string, unknown>): CountyProps | null {
  const fips = p.fips == null ? "" : String(p.fips);
  if (!/^\d{5}$/.test(fips)) return null;
  const name = String(p.name ?? "");
  return { fips, name, full: String(p.full ?? name), st: String(p.st ?? ""), state: String(p.state ?? "") };
}

/**
 * Find the county containing (lon, lat) in one decoded vector tile (z/x/y). Pure; the tile bytes
 * must already be decompressed (pmtiles does that).
 */
export function countyInTile(data: ArrayBuffer | Uint8Array, z: number, x: number, y: number, lon: number, lat: number, layer = "counties"): CountyProps | null {
  const t = tileCoords(lon, lat, z);
  if (!t || Math.floor(t.x) !== x || Math.floor(t.y) !== y) return null;
  const tile = new VectorTile(new PbfReader(data instanceof Uint8Array ? data : new Uint8Array(data)));
  const l = tile.layers[layer];
  if (!l) return null;
  const px = (t.x - x) * l.extent;
  const py = (t.y - y) * l.extent;
  for (let i = 0; i < l.length; i++) {
    const f = l.feature(i);
    if (f.type !== 3) continue; // polygons only
    const [minX, minY, maxX, maxY] = f.bbox();
    if (px < minX || px > maxX || py < minY || py > maxY) continue;
    if (insideRings(px, py, f.loadGeometry())) return toCounty(f.properties);
  }
  return null;
}

/**
 * Find the county containing (lon, lat) by reading one tile from the boundary PMTiles.
 * Tries the highest useful zoom first and steps down if that tile is missing.
 * Returns null for points outside every county (ocean, Canada, bad input).
 */
export async function pointToCounty(source: TileSource, lon: number, lat: number): Promise<CountyProps | null> {
  if (!tileCoords(lon, lat, 0)) return null;
  const header = await source.getHeader();
  const top = Math.min(header.maxZoom, MAX_LOOKUP_ZOOM);
  const bottom = Math.max(header.minZoom, Math.min(MIN_LOOKUP_ZOOM, top));
  for (let z = top; z >= bottom; z--) {
    const t = tileCoords(lon, lat, z)!;
    const x = Math.floor(t.x), y = Math.floor(t.y);
    const res = await source.getZxy(z, x, y);
    if (!res) continue;
    return countyInTile(res.data, z, x, y, lon, lat);
  }
  return null;
}
