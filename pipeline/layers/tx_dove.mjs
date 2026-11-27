// Texas dove zones — the dove hunting zone of each county, from TPWD's Outdoor Annual.
//
// Source: one TPWD Outdoor Annual page per county (pipeline/lib/tpwd.mjs). fetchSource stores
// only the "Dove" block of each page, verbatim. A county in more than one dove zone shows
// "Split county" (hatched) and its note lists each zone with its boundary. A county with no page
// shows No data.
//
// Coverage: Texas only.
import { BY_FIPS } from "../lib/counties.mjs";
import { latestRaw } from "../lib/raw.mjs";
import { SOURCE_KEY, parseSpecies, regYear, saveSnapshot, seasonText, sourceEntry } from "../lib/tpwd.mjs";

export const SPECIES = "Dove";
const ID = "tx_dove";

export const fetchSource = () => saveSnapshot(ID, SPECIES);

const CATS = [
  { code: "north", zone: "North Zone", label: "North Zone", color: "#0072B2" },
  { code: "central", zone: "Central Zone", label: "Central Zone", color: "#009E73" },
  { code: "south", zone: "South Zone", label: "South Zone", color: "#E69F00" },
  { code: "split", label: "Split county (see details)", color: "#7F3C8D", pattern: "hatch" },
];

/** "Central Zone, North of IH 10 · Regular Season Sept. 1 – Oct. 25, 2026; … · Falconry … · daily bag 15 …" */
export function zoneNote(z) {
  const parts = [[z.zone, z.boundary].filter(Boolean).join(", ")];
  const sec = z.sections[0];
  for (const s of sec?.seasons ?? []) parts.push(seasonText(s.label, s.dates));
  if (sec?.bag) parts.push(`daily bag ${sec.bag.replace(/\.$/, "")}`);
  return parts.join(" · ");
}

/** Classify one county's parsed dove block. Returns { code, note }. */
export function classify(parsed) {
  const zones = parsed.zones.filter((z) => z.sections.some((s) => s.seasons.length));
  if (!zones.length) throw new Error("TPWD dove block with no zone seasons");
  const note = zones.map(zoneNote).join(" | ");
  if (zones.length > 1) return { code: "split", note };
  const cat = CATS.find((c) => c.zone === zones[0].zone);
  if (!cat) throw new Error(`Unknown TPWD dove zone "${zones[0].zone}"`);
  return { code: cat.code, note };
}

export default function build() {
  const raw = latestRaw(ID);
  const snap = JSON.parse(raw.text);
  const asOf = raw.date;
  const counties = {};
  for (const [fips, lines] of Object.entries(snap.counties)) {
    if (!BY_FIPS.has(fips) || !fips.startsWith("48")) throw new Error(`Not a Texas county FIPS: ${fips}`);
    if (!lines.length) continue; // page without a dove block: No data (every 2026 page had one)
    const { code, note } = classify(parseSpecies(lines));
    counties[fips] = { code, note: `${regYear(snap.seasonYear).long} season: ${note}`.replace(/ - /g, " – "), confidence: "official", source: SOURCE_KEY, updated: asOf };
  }
  const used = new Set(Object.values(counties).map((r) => r.code));
  return {
    id: ID,
    title: `Texas dove zones (${regYear(snap.seasonYear).short})`,
    group: "Land, rules and risk",
    asOf,
    refresh: "annual",
    description: `${regYear(snap.seasonYear).long} regulation year. Dove hunting zone of each Texas county from the TPWD Outdoor Annual county pages; tap a county for season dates. Checked weekly for changes.`,
    coverageNote: "Texas only. Seasons can change; always check the TPWD Outdoor Annual for your county before hunting. Not legal advice.",
    categories: CATS.filter((c) => used.has(c.code)).map(({ zone, ...c }) => c),
    counties,
    points: [],
    sources: { [SOURCE_KEY]: sourceEntry(snap.seasonYear, raw.retrieved ?? raw.date) },
  };
}
