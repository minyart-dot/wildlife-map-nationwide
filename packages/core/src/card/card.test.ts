import { describe, expect, it } from "vitest";
import { parseCardParams } from "./params";
import { resolveRows, statusText } from "./resolve";
import { embedSnippet, embedUrl, mapUrl, reportUrl } from "./links";
import type { LayerFile, Manifest } from "../layers/contract";

const SITE_LAYERS = ["feral_hogs", "drought", "screwworm"];

describe("parseCardParams", () => {
  it("reads a county and defaults to every site layer, auto theme", () => {
    expect(parseCardParams("?county=48029", SITE_LAYERS)).toEqual({
      county: "48029", lat: undefined, lon: undefined, label: undefined, layers: SITE_LAYERS, theme: "auto",
    });
  });
  it("reads a point with a label", () => {
    expect(parseCardParams("?lat=29.42&lon=-98.49&label=Ranch", SITE_LAYERS)).toMatchObject({ lat: 29.42, lon: -98.49, label: "Ranch", county: undefined });
  });
  it.each(["?county=4802", "?county=48029x", "?county=abcde", "?county="])("ignores a bad FIPS (%s)", (q) => {
    expect(parseCardParams(q, SITE_LAYERS).county).toBeUndefined();
  });
  it.each(["?lat=95&lon=-98", "?lat=29&lon=-181", "?lat=abc&lon=-98", "?lat=29", "?lat=&lon=", "?lat=29&lon=Infinity"])("ignores bad coordinates (%s)", (q) => {
    const p = parseCardParams(q, SITE_LAYERS);
    expect([p.lat, p.lon, p.label]).toEqual([undefined, undefined, undefined]);
  });
  it("keeps only the site's layers from layers=, in the order given, without duplicates", () => {
    expect(parseCardParams("?county=48029&layers=drought,%20nope,feral_hogs,drought", SITE_LAYERS).layers).toEqual(["drought", "feral_hogs"]);
  });
  it("falls back to every site layer when layers= names none of them", () => {
    expect(parseCardParams("?county=48029&layers=bear,,", SITE_LAYERS).layers).toEqual(SITE_LAYERS);
  });
  it("reads theme=light|dark and ignores anything else", () => {
    expect(parseCardParams("?theme=dark", SITE_LAYERS).theme).toBe("dark");
    expect(parseCardParams("?theme=light", SITE_LAYERS).theme).toBe("light");
    expect(parseCardParams("?theme=neon", SITE_LAYERS).theme).toBe("auto");
  });
});

const hogs: LayerFile = {
  id: "feral_hogs", title: "Feral hogs", group: "Wildlife", asOf: "2026-11-01", refresh: "quarterly",
  coverageNote: "Texas only for now.",
  categories: [
    { code: "w", label: "Widespread", color: "#c0392b" },
    { code: "0", label: "None reported", color: "neutral" },
  ],
  counties: {
    "48029": { code: "w", confidence: "official", source: "tx", updated: "2026-10-15", note: "Statewide survey" },
    "48001": { code: "zz", confidence: "official", source: "tx", updated: "2026-10-15" }, // unknown category
  },
  sources: { tx: { title: "Texas A&M AgriLife", url: "https://example.org/hogs", retrieved: "2026-11-01" } },
};
const drought: LayerFile = {
  id: "drought", title: "Drought", group: "Land", asOf: "2026-09-01", refresh: "weekly",
  categories: [{ code: "d1", label: "Moderate drought", color: "#fcd37f" }],
  counties: { "48029": { code: "d1", confidence: "state", source: "usdm", updated: "2026-09-01" } },
  sources: {},
};
const entry = (f: LayerFile) => ({ file: `${f.id}.x.json`, title: f.title, group: f.group, asOf: f.asOf, refresh: f.refresh, counties: 1, points: 0, bytes: 1 });
const manifest: Manifest = { layers: { feral_hogs: entry(hogs), drought: entry(drought), screwworm: { ...entry(drought), title: "Screwworm", asOf: "2026-11-20", refresh: "daily" } } };
const NOW = new Date("2026-11-27T12:00:00Z");

describe("resolveRows", () => {
  const rows = (fips: string, errors = {}) =>
    resolveRows(fips, ["feral_hogs", "drought", "screwworm", "bear"], manifest, { feral_hogs: hogs, drought }, errors, { now: NOW, legendNotes: { feral_hogs: "Agency reports." } });

  it("returns the status with category, source, date and confidence", () => {
    const [h] = rows("48029");
    expect(h).toMatchObject({ id: "feral_hogs", state: "status", title: "Feral hogs", asOf: "2026-11-01", stale: false, legendNote: "Agency reports." });
    expect(h.category?.label).toBe("Widespread");
    expect(h.record).toMatchObject({ updated: "2026-10-15", note: "Statewide survey" });
    expect(h.source?.url).toBe("https://example.org/hogs");
    expect(h.confidence?.short).toBe("Official");
    expect(statusText(h)).toBe("Widespread (Official)");
  });
  it("gives No data (with the coverage note) for a missing county, never a status", () => {
    const [h] = rows("06037");
    expect(h).toMatchObject({ state: "nodata", coverageNote: "Texas only for now." });
    expect(h.category).toBeUndefined();
    expect(statusText(h)).toBe("No data");
  });
  it("treats a record with an unknown category as No data", () => {
    expect(rows("48001")[0].state).toBe("nodata");
  });
  it("flags stale layers and keeps a missing source as undefined", () => {
    const d = rows("48029")[1];
    expect(d).toMatchObject({ state: "status", stale: true, source: undefined });
    expect(d.confidence?.short).toBe("Statewide");
  });
  it("separates not-loaded, load errors and unpublished layers", () => {
    const r = rows("48029", { screwworm: new Error("HTTP 500") });
    expect(r[2]).toMatchObject({ id: "screwworm", state: "error", title: "Screwworm", asOf: "2026-11-20" });
    expect(rows("48029")[2].state).toBe("unpublished"); // in manifest, file not loaded, no error
    expect(r[3]).toMatchObject({ id: "bear", state: "unpublished", title: "bear", stale: false });
    expect(statusText(r[3])).toBe("No data (layer not published yet)");
  });
});

describe("links and embed snippet", () => {
  const BASE = "https://map.example.org/sub/?layer=drought&county=48029";
  it("builds page URLs relative to the site folder", () => {
    expect(embedUrl(BASE, "48029")).toBe("https://map.example.org/sub/embed.html?county=48029");
    expect(reportUrl(BASE, { county: "09110" })).toBe("https://map.example.org/sub/report.html?county=09110");
    expect(reportUrl(BASE, { lat: 29.4, lon: -98.5, label: "My ranch" })).toBe("https://map.example.org/sub/report.html?lat=29.40000&lon=-98.50000&label=My+ranch");
    expect(mapUrl("https://map.example.org/embed.html?county=1", { county: "48029" })).toBe("https://map.example.org/?county=48029");
  });
  it("drops an invalid FIPS instead of building a broken link", () => {
    expect(embedUrl(BASE, "4802")).toBe("https://map.example.org/sub/embed.html");
  });
  it("generates a lazy, titled, borderless iframe snippet", () => {
    expect(embedSnippet("https://map.example.org/", "48029", "Bexar County, TX")).toBe(
      '<iframe src="https://map.example.org/embed.html?county=48029" width="360" height="420" loading="lazy" title="County risk card: Bexar County, TX" style="border:0;max-width:100%"></iframe>'
    );
  });
  it("escapes the place name in the title attribute", () => {
    const s = embedSnippet("https://map.example.org/", "48029", 'A "quoted" <name> & co');
    expect(s).toContain('title="County risk card: A &quot;quoted&quot; &lt;name&gt; &amp; co"');
    expect(embedSnippet("https://map.example.org/", "48029")).toContain('title="County risk card"');
  });
});
