import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CountyRow, GeoIndex, PlaceRow, StateRow, ZipRow } from "./geoData";

// Small fixture chunks stand in for the static files under public/tiles/geo-<version>/.
const PLACES: Record<string, PlaceRow[]> = {
  s: [
    ["San Antonio", "TX", 29.46, -98.52, "48029", 0, 498],
    ["San Antonio", "NM", 33.92, -106.87, "35053", 1, 3],
    ["San Antonio Heights", "CA", 34.16, -117.66, "06071", 1, 2],
    ["Springfield", "IL", 39.78, -89.65, "17167", 0, 60],
    ["Springfield", "MO", 37.19, -93.29, "29077", 0, 82],
    ["Springfield", "VA", 38.78, -77.18, "51059", 1, 10],
    ["Springfield Gardens", "TX", 30.1, -97.7, "48029", 0, 1],
    ["St. Louis", "MO", 38.63, -90.24, "29510", 0, 62],
  ],
  l: [["Las Cruces", "NM", 32.32, -106.76, "35013", 0, 77]],
  e: [["Española", "NM", 35.99, -106.07, "35039", 0, 8]],
  w: [["Wheeling", "WV", 40.07, -80.69, "54069", 0, 16]],
};
const ZIPS: Record<string, ZipRow[]> = {
  "78": [
    ["78201", 29.47, -98.53, "48029"],
    ["78202", 29.43, -98.46, "48029"],
    ["78250", 29.5, -98.67, "48029"],
    ["78701", 30.27, -97.74, null],
  ],
};

vi.mock("./geoData", async (importOriginal) => {
  const real = await importOriginal<typeof import("./geoData")>();
  return {
    ...real,
    loadPlaces: vi.fn(async (key: string) => PLACES[key] ?? []),
    loadZips: vi.fn(async (prefix: string) => ZIPS[prefix] ?? []),
  };
});

const { normalize, search, splitState } = await import("./search");
const geo = await import("./geoData");

const states: StateRow[] = [
  ["TX", "Texas", "48", -106.6, 25.8, -93.5, 36.5],
  ["NM", "New Mexico", "35", -109.1, 31.3, -103, 37],
  ["VA", "Virginia", "51", -83.7, 36.5, -75.2, 39.5],
  ["WV", "West Virginia", "54", -82.6, 37.2, -77.7, 40.6],
  ["MO", "Missouri", "29", -95.8, 36, -89.1, 40.6],
  ["IL", "Illinois", "17", -91.5, 37, -87.5, 42.5],
  ["CA", "California", "06", -124.4, 32.5, -114.1, 42],
];
const counties: CountyRow[] = [
  ["48029", "Bexar", "Bexar County", "TX", -98.81, 29.11, -98.12, 29.76],
  ["35013", "Doña Ana", "Doña Ana County", "NM", -107.3, 31.78, -106.2, 32.98],
  ["29510", "St. Louis", "St. Louis city", "MO", -90.32, 38.53, -90.17, 38.77],
  ["29189", "St. Louis", "St. Louis County", "MO", -90.74, 38.39, -90.11, 38.89],
  ["51059", "Fairfax", "Fairfax County", "VA", -77.54, 38.6, -77.04, 39.06],
];
const idx: GeoIndex = {
  states,
  counties,
  byFips: new Map(counties.map((c) => [c[0], c])),
  stateName: new Map(states.map((s) => [s[0], s[1]])),
};

beforeEach(() => vi.mocked(geo.loadZips).mockClear());

describe("normalize", () => {
  it.each([
    ["Española", "espanola"],
    ["Doña Ana", "dona ana"],
    ["Saint Louis", "st louis"],
    ["St. Louis", "st louis"],
    ["SAINTE  Genevieve", "ste genevieve"],
    ["O'Fallon", "ofallon"],
    ["Coeur d’Alene", "coeur dalene"],
    ["Winston-Salem", "winston salem"],
    ["  San   Antonio ", "san antonio"],
  ])("%s -> %s", (input, out) => expect(normalize(input)).toBe(out));

  it("does not turn 'saint' inside a word into st", () => {
    expect(normalize("Saintsbury")).toBe("saintsbury");
  });
});

describe("splitState", () => {
  it.each([
    ["san antonio, tx", "san antonio", "TX"],
    ["san antonio tx", "san antonio", "TX"],
    ["san antonio texas", "san antonio", "TX"],
    ["san antonio, texas", "san antonio", "TX"],
    ["las cruces new mexico", "las cruces", "NM"],
    ["las cruces, new mexico", "las cruces", "NM"],
    ["wheeling west virginia", "wheeling", "WV"],
    ["springfield va", "springfield", "VA"],
  ])("%s", (q, name, st) => expect(splitState(q, idx)).toEqual({ name, st }));

  it.each(["texas", "west virginia", "new mexico", "san antonio", "springfield gardens"])("leaves %s alone", (q) =>
    expect(splitState(q, idx)).toEqual({ name: q, st: null })
  );
});

describe("search", () => {
  it("returns nothing for blank or 1-letter queries", async () => {
    expect(await search("  ", idx)).toEqual([]);
    expect(await search("s", idx)).toEqual([]);
  });

  it("filters towns by a trailing state", async () => {
    for (const q of ["San Antonio, TX", "san antonio texas"]) {
      const r = await search(q, idx);
      expect(r.map((x) => x.label)).toEqual(["San Antonio, TX"]);
      expect(r[0]).toMatchObject({ kind: "place", fips: "48029", lat: 29.46, lon: -98.52, sub: "Bexar County" });
    }
    const lc = await search("las cruces new mexico", idx);
    expect(lc.map((x) => x.label)).toEqual(["Las Cruces, NM"]);
  });

  it("ranks exact before prefix, incorporated before CDP, larger area first", async () => {
    const r = await search("springfield", idx);
    expect(r.map((x) => x.label)).toEqual([
      "Springfield, MO", // exact, incorporated, 82 sq mi
      "Springfield, IL", // exact, incorporated, 60 sq mi
      "Springfield, VA", // exact, CDP
      "Springfield Gardens, TX", // prefix
    ]);
    expect(r[2].sub).toBe("Fairfax County · unincorporated");
  });

  it("ranks an exact CDP above an incorporated prefix match", async () => {
    const r = await search("san antonio", idx);
    expect(r.map((x) => x.label)).toEqual(["San Antonio, TX", "San Antonio, NM", "San Antonio Heights, CA"]);
  });

  it("matches accents and 'Saint' spellings", async () => {
    expect((await search("espanola", idx))[0].label).toBe("Española, NM");
    const stl = await search("Saint Louis", idx);
    expect(stl.map((x) => `${x.kind}:${x.label}`)).toEqual(
      expect.arrayContaining(["place:St. Louis, MO", "county:St. Louis County", "county:St. Louis city"])
    );
  });

  it("finds counties and states with bounding boxes", async () => {
    const [bexar] = await search("bexar", idx);
    expect(bexar).toEqual({ kind: "county", label: "Bexar County", sub: "Texas", bbox: [-98.81, 29.11, -98.12, 29.76], fips: "48029" });
    const [tx] = await search("Texas", idx);
    expect(tx).toEqual({ kind: "state", label: "Texas", sub: "State", bbox: [-106.6, 25.8, -93.5, 36.5] });
    const wv = await search("west virginia", idx);
    expect(wv[0]).toMatchObject({ kind: "state", label: "West Virginia" });
  });

  it("searches ZIPs by prefix from the 2-digit chunk", async () => {
    const r = await search("782", idx);
    expect(geo.loadZips).toHaveBeenCalledWith("78");
    expect(r.map((x) => x.label)).toEqual(["ZIP 78201", "ZIP 78202", "ZIP 78250"]);
    expect(r[0]).toEqual({ kind: "zip", label: "ZIP 78201", sub: "Bexar County, TX", lat: 29.47, lon: -98.53, fips: "48029" });
    expect(await search("78701", idx)).toEqual([{ kind: "zip", label: "ZIP 78701", sub: "", lat: 30.27, lon: -97.74, fips: null }]);
    expect(await search("99999", idx)).toEqual([]);
  });

  it("respects the limit", async () => {
    expect(await search("782", idx, 2)).toHaveLength(2);
    expect(await search("springfield", idx, 1)).toHaveLength(1);
  });
});
