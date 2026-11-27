// County reference list + name → FIPS crosswalk.
//
// Handles: Virginia independent cities (e.g. "Richmond city" vs "Richmond County"), Louisiana
// parishes, Alaska boroughs / census areas / municipalities, "St." vs "Saint" vs "Ste.",
// spacing variants ("De Witt" / "DeWitt", "La Salle" / "LaSalle"), accents ("Doña Ana"),
// and renamed counties. Old Connecticut counties (pre-2022) do NOT map 1:1 onto the 9 planning
// regions, so they throw instead of guessing.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(readFileSync(join(here, "..", "reference", "counties.json"), "utf8"));

/** @typedef {{fips: string, name: string, full: string, st: string, state: string}} County */

/** @type {County[]} */
export const COUNTIES = ref.counties.map(([fips, name, full, st, state]) => ({ fips, name, full, st, state }));
/** @type {Map<string, County>} */
export const BY_FIPS = new Map(COUNTIES.map((c) => [c.fips, c]));

const STATE_BY_ABBR = new Map();
const ABBR_BY_NAME = new Map();
const ABBR_BY_STATE_FIPS = new Map();
for (const c of COUNTIES) {
  STATE_BY_ABBR.set(c.st, c.state);
  ABBR_BY_NAME.set(c.state.toLowerCase(), c.st);
  ABBR_BY_STATE_FIPS.set(c.fips.slice(0, 2), c.st);
}

/** Accept "TX", "tx", "Texas" or state FIPS "48"; return "TX". */
export function stateAbbr(s) {
  const t = String(s).trim();
  if (STATE_BY_ABBR.has(t.toUpperCase())) return t.toUpperCase();
  if (ABBR_BY_NAME.has(t.toLowerCase())) return ABBR_BY_NAME.get(t.toLowerCase());
  if (ABBR_BY_STATE_FIPS.has(t.padStart(2, "0"))) return ABBR_BY_STATE_FIPS.get(t.padStart(2, "0"));
  throw new Error(`Unknown state: ${s}`);
}

/** All counties in a state, sorted by FIPS. */
export function countiesInState(st) {
  const abbr = stateAbbr(st);
  return COUNTIES.filter((c) => c.st === abbr);
}

const SUFFIXES = [
  "city and borough",
  "census area",
  "planning region",
  "municipality",
  "borough",
  "county",
  "parish",
  "city",
];

/** Normalize a county name for matching. Returns { key, kind } where kind is the stripped suffix. */
export function normalizeName(raw) {
  let s = String(raw)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents: Doña → Dona
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let kind = "";
  for (const suf of SUFFIXES) {
    if (s.endsWith(" " + suf)) {
      kind = suf;
      s = s.slice(0, -suf.length - 1).trim();
      break;
    }
  }
  s = s
    .replace(/^saint /, "st ")
    .replace(/^sainte /, "ste ")
    .replace(/ /g, ""); // "de witt" == "dewitt", "la salle" == "lasalle"
  return { key: s, kind };
}

// Renamed or merged county equivalents: old name (normalized key) → current FIPS.
const ALIASES = {
  SD: { shannon: "46102" }, // Shannon County → Oglala Lakota County (2015)
  AK: { wadehampton: "02158" }, // Wade Hampton → Kusilvak Census Area (2015)
  VA: { "bedford|city": "51019" }, // Bedford city merged into Bedford County (2013)
};

const OLD_CT = new Set(["fairfield", "hartford", "litchfield", "middlesex", "newhaven", "newlondon", "tolland", "windham"]);

// Index: st → key → County[]
const INDEX = new Map();
for (const c of COUNTIES) {
  const { key } = normalizeName(c.full);
  if (!INDEX.has(c.st)) INDEX.set(c.st, new Map());
  const m = INDEX.get(c.st);
  if (!m.has(key)) m.set(key, []);
  m.get(key).push(c);
}

/**
 * Resolve a county name in a state to its 5-digit FIPS.
 * Throws if the name is unknown or ambiguous (e.g. Virginia "Richmond" without "city"/"County").
 * @param {string} state  "TX" | "Texas" | "48"
 * @param {string} name   "De Witt", "DeWitt County", "Saint Louis city", "Orleans Parish", ...
 */
export function fipsFor(state, name) {
  const st = stateAbbr(state);
  const { key, kind } = normalizeName(name);

  const alias = ALIASES[st]?.[kind === "city" ? `${key}|city` : key];
  if (alias) return alias;

  if (st === "CT" && OLD_CT.has(key)) {
    throw new Error(
      `"${name}, CT" is a pre-2022 Connecticut county. Since 2022 Census uses 9 planning regions that don't line up with the old counties; map this record explicitly and mark it lower confidence.`
    );
  }

  const candidates = INDEX.get(st)?.get(key) ?? [];
  if (candidates.length === 0) throw new Error(`No county named "${name}" in ${st}`);
  if (candidates.length === 1) return candidates[0].fips;

  // Same base name for a county and an independent city (VA "Richmond", MD "Baltimore", MO "St. Louis").
  const wantCity = kind === "city";
  const pick = candidates.filter((c) => / city$/i.test(c.full) === wantCity);
  if (kind && pick.length === 1) return pick[0].fips;
  throw new Error(
    `"${name}, ${st}" is ambiguous: ${candidates.map((c) => `${c.full} (${c.fips})`).join(" / ")}. Say "city" or "County".`
  );
}

/** Resolve a list of names; collects all errors and throws once so a run reports every problem. */
export function fipsForAll(state, names) {
  const out = [];
  const errors = [];
  for (const n of names) {
    try {
      out.push(fipsFor(state, n));
    } catch (e) {
      errors.push(e.message);
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return out;
}
