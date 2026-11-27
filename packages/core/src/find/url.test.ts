import { afterEach, describe, expect, it, vi } from "vitest";
import { buildUrl, fmtCoord, readUrl, writeUrl, type UrlState } from "./url";

const BASE = "https://map.example.org/sub/";
const at = (url: string) => vi.stubGlobal("location", new URL(url, BASE));

afterEach(() => vi.unstubAllGlobals());

describe("readUrl", () => {
  it("reads a pin link", () => {
    at("?layer=feral_hogs&lat=29.46234&lon=-98.52234&label=My%20ranch");
    expect(readUrl()).toEqual({ layer: "feral_hogs", lat: 29.46234, lon: -98.52234, label: "My ranch", county: undefined });
  });

  it("reads a county link", () => {
    at("?layer=drought&county=09110");
    expect(readUrl()).toMatchObject({ layer: "drought", county: "09110", lat: undefined, lon: undefined });
  });

  it("returns nothing for an empty query", () => {
    at("");
    expect(readUrl()).toEqual({ layer: undefined, lat: undefined, lon: undefined, label: undefined, county: undefined });
  });

  it.each([
    ["lat=abc&lon=-98"],
    ["lat=29&lon=Infinity"],
    ["lat=91&lon=-98"],
    ["lat=-90.0001&lon=0"],
    ["lat=29&lon=180.5"],
    ["lat=29"],
    ["lon=-98"],
    ["lat=&lon="],
    ["lat=%20&lon=-98"],
  ])("ignores bad coordinates: %s", (q) => {
    at("?" + q);
    const u = readUrl();
    expect(u.lat).toBeUndefined();
    expect(u.lon).toBeUndefined();
  });

  it("accepts the edges of the valid range", () => {
    at("?lat=-90&lon=180");
    expect(readUrl()).toMatchObject({ lat: -90, lon: 180 });
    at("?lat=0&lon=0");
    expect(readUrl()).toMatchObject({ lat: 0, lon: 0 });
  });

  it.each(["4802", "480290", "4802a", "abcde", "48 29", ""])("ignores county=%s", (c) => {
    at("?county=" + encodeURIComponent(c));
    expect(readUrl().county).toBeUndefined();
  });

  it("truncates long labels to 80 characters and drops empty ones", () => {
    at("?lat=1&lon=1&label=" + "x".repeat(200));
    expect(readUrl().label).toBe("x".repeat(80));
    at("?lat=1&lon=1&label=");
    expect(readUrl().label).toBeUndefined();
  });
});

describe("buildUrl", () => {
  it("keeps origin and path, rounds coordinates to 5 decimals", () => {
    at("/sub/?old=1#frag");
    expect(buildUrl({ layer: "feral_hogs", lat: 29.462345678, lon: -98.5, label: "Ranch" })).toBe(
      "https://map.example.org/sub/?layer=feral_hogs&lat=29.46235&lon=-98.50000&label=Ranch"
    );
  });

  it("prefers the pin over the county and only labels pins", () => {
    at("/");
    expect(buildUrl({ layer: "x", lat: 1, lon: 2, county: "48029" })).toBe("https://map.example.org/?layer=x&lat=1.00000&lon=2.00000");
    expect(buildUrl({ layer: "x", county: "48029", label: "ignored" })).toBe("https://map.example.org/?layer=x&county=48029");
    expect(buildUrl({})).toBe("https://map.example.org/");
  });

  it.each<UrlState>([
    { layer: "feral_hogs", lat: 29.46234, lon: -98.52234, label: "Bob's place & co. / #1 ?" },
    { layer: "drought", county: "01001" },
    { lat: -14.27806, lon: -170.7025 },
    { layer: "screwworm" },
  ])("round-trips %j through readUrl", (s) => {
    at("/sub/");
    at(buildUrl(s));
    expect(readUrl()).toEqual({ layer: undefined, lat: undefined, lon: undefined, label: undefined, county: undefined, ...s });
  });
});

describe("writeUrl", () => {
  it("replaces history only when the URL changes", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("history", { replaceState });
    at("/sub/?layer=a");
    writeUrl({ layer: "a" });
    expect(replaceState).not.toHaveBeenCalled();
    writeUrl({ layer: "b" });
    expect(replaceState).toHaveBeenCalledWith(null, "", "https://map.example.org/sub/?layer=b");
  });
});

it("fmtCoord shows 5 decimals", () => {
  expect(fmtCoord(29.4, -98)).toBe("29.40000, -98.00000");
});
