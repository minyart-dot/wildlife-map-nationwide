// Texas wild turkey — which turkey seasons each county has, from TPWD's Outdoor Annual.
//
// Source: one TPWD Outdoor Annual page per county (pipeline/lib/tpwd.mjs). fetchSource stores
// only the "Wild Turkey" block of each page, verbatim. A county page with no turkey block shows
// "No open season (none listed)"; a county with no page at all shows No data.
// "Split county": the page lists the same season (fall or spring) for more than one part of the
// county, or says part of the county has no season ("There is no season east of IH 35.").
//
// Coverage: Texas only.
import { BY_FIPS } from "../lib/counties.mjs";
import { latestRaw } from "../lib/raw.mjs";
import { SOURCE_KEY, parseSpecies, regYear, saveSnapshot, seasonText, sourceEntry, tidy } from "../lib/tpwd.mjs";

export const SPECIES = "Wild Turkey";
const ID = "tx_turkey";

export const fetchSource = () => saveSnapshot(ID, SPECIES);

const CATS = [
  { code: "fs", label: "Fall and spring seasons", color: "#1B7837" },
  { code: "s", label: "Spring season only", color: "#E69F00" },
  { code: "split", label: "Split county (see details)", color: "#7F3C8D", pattern: "hatch" },
  { code: "none", label: "No open season (none listed)", color: "neutral" },
];

const PART_CLOSED = /^Note: There is no season .+/i;
// Short notes worth showing verbatim ("No open season on Angelina National Forest lands.").
const SHOW = /no (open )?season/i;

/** One section: "Spring (North of IH 10): 1 turkey, gobblers only · Spring Season Apr. 1 – 30, 2027" */
export function sectionNote(zone, sec) {
  const where = [zone.zone, zone.boundary].filter(Boolean).join(", ");
  const parts = [`${sec.name ?? "Season"}${where ? ` (${where})` : ""}`];
  if (sec.bag) parts[0] += `: ${tidy(sec.bag)}`;
  if (sec.notes.some((n) => /^Means and Methods Restriction/i.test(n))) parts.push("shotgun, archery and crossbow only; harvest reporting within 24 hours");
  for (const s of sec.seasons) parts.push(seasonText(s.label, s.dates));
  for (const n of sec.notes) if (SHOW.test(n)) parts.push(n.replace(/^[^:]*:\s*/, ""));
  return parts.join(" · ");
}

/** Classify one county's parsed turkey block. Returns { code, note }. */
export function classify(parsed) {
  const secs = parsed.zones.flatMap((z) => z.sections.filter((s) => s.seasons.length).map((s) => ({ z, s })));
  if (!secs.length) return { code: "none", note: "TPWD's county page lists no wild turkey season for this county." };
  const names = secs.map(({ s }) => s.name);
  if (names.some((n) => n !== "Fall" && n !== "Spring")) throw new Error(`Unexpected TPWD turkey section: ${names.join(", ")}`);
  const note = secs.map(({ z, s }) => sectionNote(z, s)).join(" | ");
  const repeated = new Set(names).size !== names.length;
  const partClosed = secs.some(({ s }) => s.notes.some((n) => PART_CLOSED.test(n)));
  if (repeated || partClosed) return { code: "split", note };
  if (names.includes("Fall") && names.includes("Spring")) return { code: "fs", note };
  if (names.includes("Spring")) return { code: "s", note };
  throw new Error(`TPWD turkey: fall season without a spring season (${note}); add a category before publishing`);
}

export default function build() {
  const raw = latestRaw(ID);
  const snap = JSON.parse(raw.text);
  const asOf = raw.date;
  const counties = {};
  for (const [fips, lines] of Object.entries(snap.counties)) {
    if (!BY_FIPS.has(fips) || !fips.startsWith("48")) throw new Error(`Not a Texas county FIPS: ${fips}`);
    const { code, note } = classify(parseSpecies(lines));
    counties[fips] = { code, note: `${regYear(snap.seasonYear).long} season: ${note}`.replace(/ - /g, " – "), confidence: "official", source: SOURCE_KEY, updated: asOf };
  }
  const used = new Set(Object.values(counties).map((r) => r.code));
  return {
    id: ID,
    title: `Texas wild turkey (${regYear(snap.seasonYear).short})`,
    group: "Land, rules and risk",
    asOf,
    refresh: "annual",
    description: `${regYear(snap.seasonYear).long} regulation year. Wild turkey seasons for each Texas county from the TPWD Outdoor Annual county pages; tap a county for bag limits and dates. Checked weekly for changes.`,
    coverageNote: "Texas only. Seasons can change; always check the TPWD Outdoor Annual for your county before hunting. Not legal advice.",
    categories: CATS.filter((c) => used.has(c.code)),
    counties,
    points: [],
    sources: { [SOURCE_KEY]: sourceEntry(snap.seasonYear, raw.retrieved ?? raw.date) },
  };
}
