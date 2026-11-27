// Hunting rules — a pointer to each state's official hunting regulations, not the rules themselves.
//
// Every county in a state gets the same status (confidence "state"): "see the state agency's
// regulations", with that page as the source. No season dates, bag limits or other rules are
// compiled here, so nothing can go stale or be mistaken for legal advice.
// Agency names and URLs: packages/layers/src/state-agencies.json (shared with the panel's Links
// section). States without a regulations URL there (DC) are left out and show "No data".
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { countiesInState } from "../lib/counties.mjs";

// Date this layer was compiled. Fixed (not "today") so re-running the pipeline is reproducible.
const COMPILED = "2026-11-27";

const here = dirname(fileURLToPath(import.meta.url));
const AGENCIES_FILE = join(here, "..", "..", "packages", "layers", "src", "state-agencies.json");

export default function build() {
  const agencies = JSON.parse(readFileSync(AGENCIES_FILE, "utf8"));
  const sources = {};
  const counties = {};

  for (const st of Object.keys(agencies).sort()) {
    const a = agencies[st];
    if (!a.regulations) continue;
    const key = `regs-${st.toLowerCase()}`;
    sources[key] = {
      title: `${a.agency} hunting regulations`,
      url: a.regulations,
      retrieved: COMPILED,
    };
    const note = `Seasons and rules are set by ${a.agency}. Check the current regulation year before hunting. Not legal advice.`;
    const list = countiesInState(st);
    if (list.length === 0) throw new Error(`hunting_rules: no counties found for ${st}`);
    for (const c of list) {
      counties[c.fips] = { code: "regs", note, confidence: "state", source: key, updated: COMPILED };
    }
  }

  return {
    id: "hunting_rules",
    title: "Hunting rules",
    group: "Land, rules and risk",
    asOf: COMPILED,
    refresh: "annual",
    description:
      "Which state wildlife agency sets the hunting rules for each county, with a link to its official regulations. This is a pointer to the official rules, not the rules themselves: no seasons or limits are shown here.",
    coverageNote: "Areas without a state hunting regulations page listed (such as Washington, DC) show No data.",
    categories: [{ code: "regs", label: "See state regulations (link in details)", color: "neutral" }],
    counties,
    points: [],
    sources,
  };
}
