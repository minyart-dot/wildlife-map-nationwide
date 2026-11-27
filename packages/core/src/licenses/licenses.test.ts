import { describe, expect, it } from "vitest";
import data from "@wildlife/layers/src/state-licenses.json";
import agencies from "@wildlife/layers/src/state-agencies.json";

const states = (data as { states: Record<string, any> }).states;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const facts = (s: any) =>
  [s.licenseYear, s.hunting, s.fishing, s.hunterEd, s.freeFishingDays, ...(s.exemptions ?? [])].filter(Boolean) as { source: string; quote?: string }[];

describe("state-licenses.json", () => {
  it("only has real state keys", () => {
    for (const st of Object.keys(states)) expect(Object.keys(agencies)).toContain(st);
  });
  it("every fact has an https source and a quote; every entry has a checked date", () => {
    for (const [st, s] of Object.entries(states)) {
      expect(s.checked, st).toMatch(DATE);
      expect(typeof s.agency, st).toBe("string");
      for (const f of facts(s)) {
        expect(f.source, st).toMatch(/^https:\/\//);
        expect((f.quote ?? "").length, `${st} quote`).toBeGreaterThan(0);
      }
      if (s.buy) expect(s.buy.url, st).toMatch(/^https:\/\//);
      for (const n of [s.hunting, s.fishing]) if (n) expect([true, false, null]).toContain(n.required);
    }
  });
});
