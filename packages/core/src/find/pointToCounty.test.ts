import { describe, expect, it } from "vitest";
import { PbfWriter } from "pbf";
import { countyInTile, insideRings, pointToCounty, tileCoords, type TileSource } from "./pointToCounty";

// ---- A tiny Mapbox Vector Tile encoder (spec 2.1), enough for polygon test fixtures. ----
type Pt = [number, number];
interface FeatureIn { props: Record<string, string>; rings: Pt[][] }
const zig = (n: number) => (n << 1) ^ (n >> 31);
const cmd = (id: number, count: number) => (count << 3) | id;

function encodeGeometry(rings: Pt[][]): number[] {
  const out: number[] = [];
  let cx = 0, cy = 0;
  for (const ring of rings) {
    const pts = ring.slice(0, -1); // fixtures repeat the first point; MVT closes with ClosePath
    out.push(cmd(1, 1), zig(pts[0][0] - cx), zig(pts[0][1] - cy));
    [cx, cy] = pts[0];
    out.push(cmd(2, pts.length - 1));
    for (const [x, y] of pts.slice(1)) {
      out.push(zig(x - cx), zig(y - cy));
      cx = x;
      cy = y;
    }
    out.push(cmd(7, 1));
  }
  return out;
}

function encodeTile(layerName: string, features: FeatureIn[], extent = 4096): Uint8Array {
  const keys: string[] = [];
  const values: string[] = [];
  const idx = (arr: string[], v: string) => (arr.includes(v) ? arr.indexOf(v) : arr.push(v) - 1);
  const encoded = features.map((f) => ({
    tags: Object.entries(f.props).flatMap(([k, v]) => [idx(keys, k), idx(values, v)]),
    geometry: encodeGeometry(f.rings),
  }));
  const pbf = new PbfWriter();
  pbf.writeMessage(3, (_: null, p: PbfWriter) => {
    p.writeVarintField(15, 2);
    p.writeStringField(1, layerName);
    for (const f of encoded)
      p.writeMessage(2, (_f: null, q: PbfWriter) => {
        q.writePackedVarint(2, f.tags);
        q.writeVarintField(3, 3); // POLYGON
        q.writePackedVarint(4, f.geometry);
      }, null);
    for (const k of keys) p.writeStringField(3, k);
    for (const v of values) p.writeMessage(4, (_v: null, q: PbfWriter) => q.writeStringField(1, v), null);
    p.writeVarintField(5, extent);
  }, null);
  return pbf.finish();
}

const square = (x0: number, y0: number, x1: number, y1: number, cw = true): Pt[] =>
  cw ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] : [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]];

// ---- Fixture: one z10 tile around San Antonio, TX ----
const Z = 10;
const t0 = tileCoords(-98.49, 29.42, Z)!;
const TX = Math.floor(t0.x), TY = Math.floor(t0.y);
/** lon/lat of tile pixel (px, py) in the fixture tile. */
function lonLat(px: number, py: number): [number, number] {
  const n = 2 ** Z;
  const lon = ((TX + px / 4096) / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (TY + py / 4096)) / n))) * 180) / Math.PI;
  return [lon, lat];
}
const props = (fips: string, name: string) => ({ fips, name, full: `${name} County`, st: "TX", state: "Texas" });
const tile = encodeTile("counties", [
  // Square with a square hole in the middle.
  { props: props("48029", "Bexar"), rings: [square(0, 0, 2000, 2000), square(800, 800, 1200, 1200, false)] },
  // Multipolygon: two separate squares.
  { props: props("48091", "Comal"), rings: [square(2500, 0, 3000, 1000), square(2500, 3000, 3000, 3500)] },
]);

describe("countyInTile (synthetic MVT)", () => {
  it("finds the county a point is inside", () => {
    const [lon, lat] = lonLat(300, 300);
    expect(countyInTile(tile, Z, TX, TY, lon, lat)).toEqual({ fips: "48029", name: "Bexar", full: "Bexar County", st: "TX", state: "Texas" });
  });
  it("returns null outside every polygon", () => {
    const [lon, lat] = lonLat(3800, 3800);
    expect(countyInTile(tile, Z, TX, TY, lon, lat)).toBeNull();
  });
  it("treats a hole as outside", () => {
    const [lon, lat] = lonLat(1000, 1000);
    expect(countyInTile(tile, Z, TX, TY, lon, lat)).toBeNull();
  });
  it("finds both parts of a multipolygon", () => {
    expect(countyInTile(tile, Z, TX, TY, ...lonLat(2700, 500))?.fips).toBe("48091");
    expect(countyInTile(tile, Z, TX, TY, ...lonLat(2700, 3200))?.fips).toBe("48091");
    expect(countyInTile(tile, Z, TX, TY, ...lonLat(2700, 2000))).toBeNull(); // between the parts
  });
  it("returns null when the point is not in this tile or the layer is missing", () => {
    expect(countyInTile(tile, Z, TX + 1, TY, ...lonLat(300, 300))).toBeNull();
    expect(countyInTile(tile, Z, TX, TY, ...lonLat(300, 300), "states")).toBeNull();
  });
});

describe("pointToCounty", () => {
  const source = (maxZoom: number, tiles: Record<string, Uint8Array>): TileSource & { calls: string[] } => {
    const calls: string[] = [];
    return {
      calls,
      getHeader: async () => ({ minZoom: 0, maxZoom }),
      getZxy: async (z, x, y) => {
        calls.push(`${z}/${x}/${y}`);
        const t = tiles[`${z}/${x}/${y}`];
        return t ? { data: t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer } : undefined;
      },
    };
  };
  it("reads the single z10 tile that holds the point", async () => {
    const s = source(12, { [`10/${TX}/${TY}`]: tile });
    expect((await pointToCounty(s, ...lonLat(300, 300)))?.fips).toBe("48029");
    expect(s.calls).toEqual([`10/${TX}/${TY}`]);
  });
  it("steps down a zoom when a tile is missing, and gives up below z8", async () => {
    const s = source(10, {});
    expect(await pointToCounty(s, -98.49, 29.42)).toBeNull();
    expect(s.calls.map((c) => c.split("/")[0])).toEqual(["10", "9", "8"]);
  });
  it("ignores impossible coordinates without fetching", async () => {
    const s = source(10, {});
    expect(await pointToCounty(s, -98.49, 89)).toBeNull();
    expect(await pointToCounty(s, NaN, 29)).toBeNull();
    expect(s.calls).toEqual([]);
  });
});

describe("insideRings", () => {
  it("handles a concave ring", () => {
    const u = [[0, 0], [10, 0], [10, 10], [7, 10], [7, 3], [3, 3], [3, 10], [0, 10], [0, 0]].map(([x, y]) => ({ x, y }));
    expect(insideRings(1, 5, [u])).toBe(true);
    expect(insideRings(5, 5, [u])).toBe(false);
  });
});
