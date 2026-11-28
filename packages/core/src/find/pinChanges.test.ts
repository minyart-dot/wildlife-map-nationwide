import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayerFile } from "../layers/contract";
import { compareSnapshot, describePinChange, findPinChanges, layersToCheck, nextSnapshot, snapshotFor, statusCode } from "./pinChanges";
import { loadPins, savePin, updatePins, type SavedPin } from "./pins";

const layer = (id: string, title: string, counties: Record<string, string>): LayerFile => ({
  id,
  title,
  group: "g",
  asOf: "2026-11-24",
  refresh: "weekly",
  categories: [
    { code: "D1", label: "D1 Moderate", color: "#fc0" },
    { code: "D2", label: "D2 Severe", color: "#f80" },
  ],
  counties: Object.fromEntries(Object.entries(counties).map(([f, code]) => [f, { code, confidence: "official", source: "s", updated: "2026-11-24" }])),
  sources: {},
});

const drought = layer("drought", "Drought", { "48171": "D2", "48029": "D1", "48001": "BOGUS" });
const hogs = layer("feral_hogs", "Feral hogs", { "48171": "D1" });
const ids = ["drought", "feral_hogs", "screwworm"];
const pin = (over: Partial<SavedPin>): SavedPin => ({ id: "p1", lat: 30.3, lon: -98.9, label: "Home", saved: "2026-11-01", fips: "48171", county: "Gillespie County, TX", ...over });

describe("statusCode / snapshotFor", () => {
  it("returns the code, or null for No data (no record or unknown code)", () => {
    expect(statusCode(drought, "48171")).toBe("D2");
    expect(statusCode(drought, "06001")).toBeNull();
    expect(statusCode(drought, "48001")).toBeNull();
  });
  it("only includes loaded layers", () => {
    expect(snapshotFor("48171", ids, { drought })).toEqual({ drought: "D2" });
    expect(snapshotFor("06001", ids, { drought, feral_hogs: hogs })).toEqual({ drought: null, feral_hogs: null });
  });
});

describe("compareSnapshot", () => {
  it("reports a category change with labels", () => {
    expect(compareSnapshot({ drought: "D1" }, "48171", ids, { drought })).toEqual([{ layerId: "drought", layer: "Drought", from: "D1 Moderate", to: "D2 Severe" }]);
  });
  it("treats No data ↔ category as a change when both sides are known", () => {
    expect(compareSnapshot({ drought: null }, "48171", ids, { drought })[0]).toMatchObject({ from: "No data", to: "D2 Severe" });
    expect(compareSnapshot({ feral_hogs: "D1" }, "06001", ids, { feral_hogs: hogs })[0]).toMatchObject({ from: "D1 Moderate", to: "No data" });
  });
  it("never counts a layer that isn't loaded, or isn't in the snapshot, as a change", () => {
    expect(compareSnapshot({ drought: "D1", screwworm: "x" }, "48171", ids, {})).toEqual([]);
    expect(compareSnapshot({ screwworm: "x" }, "48171", ids, { drought })).toEqual([]);
    expect(compareSnapshot(undefined, "48171", ids, { drought })).toEqual([]);
    expect(compareSnapshot({ drought: "D2" }, "48171", ids, { drought })).toEqual([]);
  });
  it("ignores layers this site doesn't show", () => {
    expect(compareSnapshot({ drought: "D1" }, "48171", ["feral_hogs"], { drought })).toEqual([]);
  });
});

describe("findPinChanges / describePinChange", () => {
  it("lists only pins with a county, a snapshot and a change", () => {
    const pins = [
      pin({ snap: { drought: "D1", feral_hogs: "D1" } }),
      pin({ id: "p2", label: "Lease", fips: "48029", county: "Bexar County, TX", snap: { drought: "D1" } }),
      pin({ id: "p3", fips: undefined, snap: { drought: "D1" } }),
      pin({ id: "p4", snap: undefined }),
    ];
    const found = findPinChanges(pins, ids, { drought, feral_hogs: hogs });
    expect(found.map((c) => c.pin.id)).toEqual(["p1"]);
    expect(describePinChange(found[0])).toBe("Home (Gillespie County, TX) — Drought: D1 Moderate → D2 Severe");
  });
  it("doesn't repeat the county when the label already names it", () => {
    const [c] = findPinChanges([pin({ label: "Pin in Gillespie County, TX", snap: { drought: "D1" } })], ids, { drought });
    expect(describePinChange(c)).toBe("Pin in Gillespie County, TX — Drought: D1 Moderate → D2 Severe");
  });
});

describe("nextSnapshot", () => {
  it("silently fills missing layers but keeps changed ones until acknowledged", () => {
    expect(nextSnapshot({ drought: "D1" }, "48171", ids, { drought, feral_hogs: hogs }, false)).toEqual({ drought: "D1", feral_hogs: "D1" });
    expect(nextSnapshot({ drought: "D1" }, "48171", ids, { drought }, false)).toBeNull();
  });
  it("acknowledging takes current values for loaded layers and keeps the rest", () => {
    expect(nextSnapshot({ drought: "D1", screwworm: "x" }, "48171", ids, { drought }, true)).toEqual({ drought: "D2", screwworm: "x" });
    expect(nextSnapshot({ drought: "D2" }, "48171", ids, { drought }, true)).toBeNull();
  });
  it("gives pins saved before this feature a snapshot", () => {
    expect(nextSnapshot(undefined, "48171", ids, { drought }, false)).toEqual({ drought: "D2" });
    expect(nextSnapshot(undefined, "48171", ids, {}, false)).toEqual({});
  });
});

describe("layersToCheck", () => {
  it("loads only layers in some snapshot, shown by the site and published", () => {
    const pins = [pin({ snap: { drought: "D1", lyme: "x" } }), pin({ id: "p2", snap: { feral_hogs: null } }), pin({ id: "p3", fips: undefined, snap: { screwworm: "x" } })];
    expect(layersToCheck(pins, ids, (id) => id !== "feral_hogs")).toEqual(["drought"]);
    expect(layersToCheck([], ids, () => true)).toEqual([]);
  });
});

describe("pins storage with snapshots", () => {
  const m = new Map<string, string>();
  beforeEach(() => {
    m.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("saves and updates fips, county and snapshot", () => {
    const [p] = savePin(30.3, -98.9, "Home", { fips: "48171", county: "Gillespie County, TX", snap: { drought: "D1" } })!;
    expect(p).toMatchObject({ fips: "48171", county: "Gillespie County, TX", snap: { drought: "D1" } });
    const next = updatePins({ [p.id]: { snap: { drought: "D2" } } })!;
    expect(next[0].snap).toEqual({ drought: "D2" });
    expect(loadPins()[0]).toMatchObject({ fips: "48171", snap: { drought: "D2" } });
  });

  it("returns null when storage throws", () => {
    const fail = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: fail, setItem: fail, removeItem: fail });
    expect(updatePins({ x: { snap: {} } })).toBeNull();
    expect(loadPins()).toEqual([]);
  });
});
