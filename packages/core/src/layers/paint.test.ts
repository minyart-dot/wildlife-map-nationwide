import { describe, expect, it } from "vitest";
import type { LayerFile } from "./contract";
import { categoryColor, DATA_LAYER, dataLayers, NEUTRAL, patternId, POINT_SOURCE, pointLayers } from "./paint";

const rec = (code: string, confidence: "official" | "regional" | "state" = "official") => ({ code, confidence, source: "s", updated: "2026-01-01" });

function layer(counties: LayerFile["counties"], extra: Partial<LayerFile> = {}): LayerFile {
  return {
    id: "test",
    title: "Test",
    group: "Wildlife",
    asOf: "2026-01-01",
    refresh: "annual",
    categories: [
      { code: "present", label: "Present", color: "#aa0000" },
      { code: "suspected", label: "Suspected", color: "#ffaa00", pattern: "hatch" },
      { code: "absent", label: "Absent", color: "neutral" },
      { code: "unused", label: "Unused", color: "#0000aa" },
    ],
    counties,
    sources: { s: { title: "Source", url: "https://example.gov", retrieved: "2026-01-01" } },
    ...extra,
  };
}

const NONE = "rgba(0,0,0,0)";
const byId = (layers: ReturnType<typeof dataLayers>["layers"]) => new Map(layers.map((l) => [l.id, l as unknown as Record<string, any>]));

describe("dataLayers", () => {
  it("returns no layers for null", () => {
    expect(dataLayers(null, "light")).toEqual({ layers: [], sources: {} });
    expect(pointLayers(null, "dark")).toEqual([]);
  });

  it("groups FIPS by category into one match expression, in category order", () => {
    const l = layer({ "48029": rec("present"), "48013": rec("absent"), "48091": rec("present"), "06001": rec("suspected") });
    const { layers, sources } = dataLayers(l, "light");
    const fill = byId(layers).get(DATA_LAYER.fill)!;
    expect(fill.source).toBe("wm-boundaries");
    expect(fill["source-layer"]).toBe("counties");
    expect(fill.paint["fill-color"]).toEqual([
      "match",
      ["get", "fips"],
      ["48029", "48091"],
      "#aa0000",
      ["06001"],
      "#ffaa00",
      ["48013"],
      NEUTRAL.light,
      NONE,
    ]);
    expect(fill.paint["fill-opacity"]).toBe(0.72);
    expect(sources).toEqual({});
  });

  it("uses the theme's neutral gray", () => {
    const l = layer({ "48013": rec("absent") });
    const dark = byId(dataLayers(l, "dark").layers).get(DATA_LAYER.fill)!;
    expect(dark.paint["fill-color"]).toEqual(["match", ["get", "fips"], ["48013"], NEUTRAL.dark, NONE]);
    expect(categoryColor("neutral", "light")).toBe(NEUTRAL.light);
    expect(categoryColor("#123456", "dark")).toBe("#123456");
  });

  it("adds no pattern layers when every county is official and no category is hatched", () => {
    const { layers } = dataLayers(layer({ "48029": rec("present"), "48013": rec("absent") }), "light");
    expect(layers.map((x) => x.id)).toEqual([DATA_LAYER.fill]);
  });

  it("falls back to a transparent fill when no county has data", () => {
    const fill = byId(dataLayers(layer({}), "light").layers).get(DATA_LAYER.fill)!;
    expect(fill.paint["fill-color"]).toBe(NONE);
  });

  it("adds crosshatch, regional and state pattern layers only for the counties that need them", () => {
    const l = layer({
      "48029": rec("present"),
      "06001": rec("suspected"),
      "35013": rec("present", "regional"),
      "35001": rec("absent", "regional"),
      "56001": rec("present", "state"),
    });
    const { layers } = dataLayers(l, "dark");
    expect(layers.map((x) => x.id)).toEqual([DATA_LAYER.fill, DATA_LAYER.catHatch, DATA_LAYER.regional, DATA_LAYER.state]);
    const m = byId(layers);
    const inList = (fips: string[]) => ["in", ["get", "fips"], ["literal", fips]];
    expect(m.get(DATA_LAYER.catHatch)!.filter).toEqual(inList(["06001"]));
    expect(m.get(DATA_LAYER.catHatch)!.paint["fill-pattern"]).toBe(patternId("cross", "dark"));
    expect(m.get(DATA_LAYER.regional)!.filter).toEqual(inList(["35001", "35013"]));
    expect(m.get(DATA_LAYER.regional)!.paint["fill-pattern"]).toBe("wm-pat-hatch-dark");
    expect(m.get(DATA_LAYER.state)!.filter).toEqual(inList(["56001"]));
    expect(m.get(DATA_LAYER.state)!.paint["fill-pattern"]).toBe("wm-pat-dots-dark");
    // Statewide statuses get a lighter tint on top of the dots.
    expect(m.get(DATA_LAYER.fill)!.paint["fill-opacity"]).toEqual(["case", inList(["56001"]), 0.4, 0.72]);
  });

  it("builds a GeoJSON source and a point layer for points", () => {
    const l = layer(
      { "48029": rec("present") },
      {
        points: [
          { lat: 29.4, lon: -98.5, label: "Report A", date: "2026-01-01", confirmed: true, approx: true, source: "s" },
          { lat: 30, lon: -97, label: "Report B", date: "2026-01-02", confirmed: false, approx: true, source: "s" },
        ],
      }
    );
    const { sources } = dataLayers(l, "light");
    expect(sources[POINT_SOURCE]).toEqual({
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: [
          { type: "Feature", id: 0, geometry: { type: "Point", coordinates: [-98.5, 29.4] }, properties: { i: 0, label: "Report A", confirmed: true } },
          { type: "Feature", id: 1, geometry: { type: "Point", coordinates: [-97, 30] }, properties: { i: 1, label: "Report B", confirmed: false } },
        ],
      },
    });
    const [pts] = pointLayers(l, "light") as unknown as Record<string, any>[];
    expect(pts).toMatchObject({ id: DATA_LAYER.points, type: "circle", source: POINT_SOURCE });
    // Confirmed = filled, unconfirmed = hollow: not color alone.
    expect(pts.paint["circle-color"]).toEqual(["case", ["get", "confirmed"], "#1b1f24", NONE]);
  });
});
