// Feral hogs (feral swine) — v1 seed.
//
// Texas: USDA APHIS county map of feral swine populations, 2024 — every Texas county except
// Dallam, El Paso, Hansford and Sherman (from the owner's project spec, section 7).
// Other states: not compiled yet. They come from wildlife-map-prototype.html in Phase 3, and
// later from USDA's county table. Counties left out of `counties` show "No data" — never "None".
import { countiesInState, fipsForAll } from "../lib/counties.mjs";

// Date this seed was compiled. Fixed (not "today") so re-running the pipeline is reproducible.
const COMPILED = "2026-11-27";

export default function build() {
  const sources = {
    "usda-aphis-2024": {
      title: "USDA APHIS Wildlife Services, Feral Swine Population Distribution — county map, 2024",
      url: "https://www.aphis.usda.gov/operational-wildlife-activities/feral-swine/distribution",
      retrieved: COMPILED,
    },
  };

  const noPopulation = new Set(fipsForAll("TX", ["Dallam", "El Paso", "Hansford", "Sherman"]));
  const counties = {};
  for (const c of countiesInState("TX")) {
    counties[c.fips] = noPopulation.has(c.fips)
      ? {
          code: "0",
          note: "Not shown with feral swine on USDA's 2024 county map. This means no population was reported, not that hogs are confirmed absent.",
          confidence: "official",
          source: "usda-aphis-2024",
          updated: COMPILED,
        }
      : {
          code: "p",
          note: "Shown with feral swine on USDA's 2024 county map. The map shows presence only, not how widespread.",
          confidence: "official",
          source: "usda-aphis-2024",
          updated: COMPILED,
        };
  }

  return {
    id: "feral_hogs",
    title: "Feral hogs",
    group: "Wildlife",
    asOf: COMPILED,
    refresh: "quarterly",
    description: "Where feral swine populations are reported, by county.",
    coverageNote: "v1 covers Texas only. Other states show No data until their county lists are added.",
    categories: [
      { code: "p", label: "Present", color: "#1D9E75" },
      { code: "0", label: "No population reported", color: "neutral" },
    ],
    counties,
    points: [],
    sources,
  };
}
