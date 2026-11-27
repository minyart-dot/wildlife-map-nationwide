import { describe, expect, it } from "vitest";
import { pickSponsor, sponsorProblems, validateSponsorsFile, type Sponsor } from "./sponsors";
import { isHttpsUrl, localDay } from "./shared";

// Test fixtures only (example.com); real sponsors live in sites/<site>/sponsors.json.
const base = { url: "https://example.com/", start: "2026-01-01", end: "2026-12-31" };
const s = (over: Partial<Sponsor> & { id: string }): Sponsor => ({ name: over.id, ...base, ...over });
const at = (day: string) => new Date(`${day}T12:00:00`); // local noon
const travis = { fips: "48453", st: "TX", layer: "feral_hogs" };
const pick = (sponsors: unknown[], where = travis, day = "2026-06-01") => pickSponsor({ sponsors }, where, at(day))?.sponsor.id ?? null;

describe("pickSponsor", () => {
  it("returns null for an absent, empty or malformed file", () => {
    expect(pickSponsor(null, travis, at("2026-06-01"))).toBeNull();
    expect(pickSponsor(undefined, travis, at("2026-06-01"))).toBeNull();
    expect(pickSponsor({ sponsors: [] }, travis, at("2026-06-01"))).toBeNull();
    expect(pickSponsor({}, travis, at("2026-06-01"))).toBeNull();
    expect(pickSponsor("<!doctype html>", travis, at("2026-06-01"))).toBeNull();
  });

  it("matches by county FIPS or by state, and reports which", () => {
    expect(pickSponsor({ sponsors: [s({ id: "c", counties: ["48453"] })] }, travis, at("2026-06-01"))?.scope).toBe("county");
    expect(pickSponsor({ sponsors: [s({ id: "st", states: ["TX"] })] }, travis, at("2026-06-01"))?.scope).toBe("state");
    expect(pick([s({ id: "other", counties: ["48029"] }), s({ id: "ok", states: ["OK"] })])).toBeNull();
  });

  it("prefers a county match over a state match, whatever the order or dates", () => {
    const state = s({ id: "a-state", states: ["TX"], start: "2025-01-01" });
    const county = s({ id: "z-county", counties: ["48453"], start: "2026-05-01" });
    expect(pick([state, county])).toBe("z-county");
    expect(pick([county, state])).toBe("z-county");
  });

  it("applies the layer filter", () => {
    const hogsOnly = s({ id: "hogs", counties: ["48453"], layers: ["feral_hogs"] });
    expect(pick([hogsOnly])).toBe("hogs");
    expect(pick([hogsOnly], { ...travis, layer: "drought" })).toBeNull();
    expect(pickSponsor({ sponsors: [hogsOnly] }, { fips: "48453", st: "TX", layer: null }, at("2026-06-01"))).toBeNull();
    // Same area: the one aimed at the active layer wins over a general one.
    const general = s({ id: "aaa-general", counties: ["48453"], start: "2025-01-01" });
    expect(pick([general, hogsOnly])).toBe("hogs");
    expect(pick([general, hogsOnly], { ...travis, layer: "drought" })).toBe("aaa-general");
  });

  it("only shows entries inside their start..end window (inclusive, visitor's local day)", () => {
    const x = s({ id: "x", counties: ["48453"], start: "2026-03-01", end: "2026-03-31" });
    expect(pick([x], travis, "2026-02-28")).toBeNull();
    expect(pick([x], travis, "2026-03-01")).toBe("x");
    expect(pick([x], travis, "2026-03-31")).toBe("x");
    expect(pick([x], travis, "2026-04-01")).toBeNull();
    expect(pickSponsor({ sponsors: [x] }, travis, new Date(2026, 2, 31, 23, 59))?.sponsor.id).toBe("x");
  });

  it("breaks ties deterministically: earlier start, then id", () => {
    const a = s({ id: "b-early", states: ["TX"], start: "2026-01-01" });
    const b = s({ id: "a-late", states: ["TX"], start: "2026-02-01" });
    expect(pick([b, a])).toBe("b-early");
    const c = s({ id: "beta", states: ["TX"] });
    const d = s({ id: "alpha", states: ["TX"] });
    expect(pick([c, d])).toBe("alpha");
    expect(pick([d, c])).toBe("alpha");
  });

  it("skips malformed entries instead of showing them", () => {
    expect(pick([{ ...s({ id: "http", counties: ["48453"] }), url: "http://example.com/" }])).toBeNull();
    expect(pick([{ ...s({ id: "js", counties: ["48453"] }), url: "javascript:alert(1)" }])).toBeNull();
    expect(pick([{ id: "partial", counties: ["48453"] }])).toBeNull();
    expect(pick([s({ id: "both", counties: ["48453"], states: ["TX"] })])).toBeNull();
    expect(pick([{ ...s({ id: "num", counties: ["48453"] }), counties: [48453] }])).toBeNull();
  });
});

describe("sponsor validation", () => {
  const ok = s({ id: "ok", counties: ["48453"], category: "Hog control", tagline: "Trapping and removal", layers: ["feral_hogs"], logo: "sponsors/ok.svg" });

  it("accepts a complete entry and an empty file", () => {
    expect(sponsorProblems(ok)).toEqual([]);
    expect(validateSponsorsFile({ $schema: "x", _about: "y", sponsors: [] })).toEqual([]);
  });

  it("reports bad fields", () => {
    expect(validateSponsorsFile({})).toEqual(['"sponsors" must be a list (use [] for none)']);
    expect(validateSponsorsFile({ sponsors: [], extra: 1 })).toContain('unknown top-level field "extra"');
    expect(sponsorProblems({ ...ok, url: "http://example.com" })).toContain("url must be a full https:// link");
    expect(sponsorProblems({ ...ok, counties: ["4845"] })).toContain('county "4845" must be a 5-digit FIPS string');
    expect(sponsorProblems({ ...ok, start: "2026-02-30" })).toContain("start must be a date YYYY-MM-DD");
    expect(sponsorProblems({ ...ok, start: "2027-01-01" })).toContain("start is after end");
    expect(sponsorProblems({ ...ok, logo: "https://cdn.example.com/x.png" })).toHaveLength(1);
    expect(sponsorProblems({ ...ok, price: 5 })).toContain('unknown field "price"');
    const { counties: _c, ...noArea } = ok;
    expect(sponsorProblems(noArea)).toContain('give exactly one of "counties" or "states"');
    expect(validateSponsorsFile({ sponsors: [ok, ok] })).toContain("sponsor ok: duplicate id");
  });

  it("checks references when given lookups", () => {
    const opts = { counties: new Set(["48453"]), states: new Set(["TX"]), layers: new Set(["drought"]), logoExists: () => false };
    expect(sponsorProblems(ok, opts)).toEqual(['layer "feral_hogs" is not a known layer id', "logo file public/sponsors/ok.svg not found"]);
    expect(sponsorProblems(s({ id: "x", counties: ["99999"] }), opts)).toEqual(['county "99999" is not a current county FIPS']);
    expect(sponsorProblems(s({ id: "x", states: ["PR"] }), opts)).toEqual(['state "PR" is not one of the 50 states + DC']);
  });
});

describe("helpers", () => {
  it("localDay uses the local calendar day", () => {
    expect(localDay(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
    expect(localDay(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });
  it("isHttpsUrl accepts only https links to a real host", () => {
    expect(isHttpsUrl("https://example.com/a?b=c")).toBe(true);
    for (const bad of ["http://example.com", "//example.com", "javascript:alert(1)", "https://localhost/", "https://user:pw@example.com/", "", 5])
      expect(isHttpsUrl(bad)).toBe(false);
  });
});
