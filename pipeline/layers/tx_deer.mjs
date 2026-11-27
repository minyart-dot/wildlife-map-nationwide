// Texas white-tailed deer — bag limit and seasons by county, from TPWD's Outdoor Annual.
//
// Source: one TPWD Outdoor Annual page per county (pipeline/lib/tpwd.mjs). fetchSource stores
// only the "White-tailed Deer" block of each page, verbatim. Each county shows its bag limit
// (normalized wording); a county with more than one deer zone shows "Split county" (hatched)
// and its note lists each zone with its boundary. A county page with no deer block shows
// "No open season (none listed)"; a county with no page at all shows No data.
//
// Coverage: Texas only.
import { BY_FIPS } from "../lib/counties.mjs";
import { latestRaw } from "../lib/raw.mjs";
import { SOURCE_KEY, parseSpecies, regYear, saveSnapshot, seasonText, sourceEntry } from "../lib/tpwd.mjs";

export const SPECIES = "White-tailed Deer";
const ID = "tx_deer";

export const fetchSource = () => saveSnapshot(ID, SPECIES);

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const num = (s) => (s in WORDS ? WORDS[s] : Number(s));

/**
 * "4 deer, no more than 2 bucks, and no more than 2 antlerless, all seasons combined."
 *   → { label: "4 deer, no more than 2 bucks and 2 antlerless", code: "4d2b2a", n, b, a }
 * Throws on wording it doesn't recognise (fix the parser; never guess).
 */
export function normalizeBag(text) {
  const t = text.toLowerCase();
  const n = /^(\d+|one|two|three|four|five|six)\b/.exec(t)?.[1];
  const b = /no more than (\d+|one|two|three|four|five|six) bucks?\b/.exec(t)?.[1];
  const a = /no more than (\d+|one|two|three|four|five|six) antlerless\b/.exec(t)?.[1];
  if (!n || !b) throw new Error(`Unrecognised TPWD deer bag limit: "${text}"`);
  const [N, B, A] = [num(n), num(b), a ? num(a) : 0];
  return {
    label: `${N} deer, no more than ${B} buck${B === 1 ? "" : "s"}${A ? ` and ${A} antlerless` : ""}`,
    code: `${N}d${B}b${A ? `${A}a` : ""}`,
    n: N,
    b: B,
    a: A,
  };
}

// Fixed palette (Okabe–Ito based, distinguishable with common color-vision deficiencies),
// assigned in category order. "Split" is hatched; "No open season" is neutral.
const PALETTE = ["#0072B2", "#E69F00", "#009E73", "#CC79A7", "#56B4E9", "#D55E00", "#F0E442", "#999933"];
const SPLIT = { code: "split", label: "Split county (see details)", color: "#7F3C8D", pattern: "hatch" };
const NONE = { code: "none", label: "No open season (none listed)", color: "neutral" };

const LABEL = { "General Season": "General" };
const SPECIAL_LATE = /harvest is restricted to antlerless deer and unbranched antlered bucks/i;

function seasonPart(s) {
  let label = LABEL[s.label] ?? s.label;
  if (s.label === "Special Late" && (s.notes ?? []).some((n) => SPECIAL_LATE.test(n))) label += " (antlerless and unbranched bucks only)";
  // Short dated notes under a season, e.g. "Antlerless Deer: Nov. 7-29, antlerless deer by hunting license tag."
  const extra = (s.notes ?? [])
    .filter((n) => /^Antlerless/i.test(n) && /\b(Jan|Feb|Mar|Apr|May|June|July|Aug|Sept|Oct|Nov|Dec)\.? \d/.test(n))
    .map((n) => n.replace(/^[^:]*:\s*/, "").replace(/\.$/, ""));
  return seasonText(label, s.dates) + (extra.length ? ` (${extra.join("; ")})` : "");
}

/** Compact note for one zone: "North Zone · 5 deer, no more than 2 bucks · Archery Only Oct. 3 – Nov. 6, 2026 · …" */
export function zoneNote(z) {
  const sec = z.sections[0];
  const head = [z.zone, z.boundary].filter(Boolean).join(", ");
  const parts = [head];
  if (sec?.bag) parts.push(normalizeBag(sec.bag).label);
  const notes = z.sections.flatMap((s) => s.notes);
  if (notes.some((n) => /^Antler Restrictions/i.test(n))) parts.push("antler restrictions (13-inch inside spread rule)");
  if (notes.some((n) => /^Mandatory Harvest Reporting/i.test(n))) parts.push("mandatory harvest reporting");
  if (notes.some((n) => /^Means and Methods Restriction/i.test(n))) parts.push("archery and crossbow only in some seasons (see TPWD)");
  if (notes.some((n) => /^CWD Check Stations/i.test(n))) parts.push("mandatory CWD check stations");
  for (const s of z.sections) for (const season of s.seasons) parts.push(seasonPart(season));
  for (const n of notes) if (/no open season/i.test(n)) parts.push(n);
  return parts.filter(Boolean).join(" · ").replace(/ - /g, " – ");
}

/** Classify one county's parsed deer block. Returns { kind: "bag"|"split"|"none", bag?, note }. */
export function classify(parsed) {
  const zones = parsed.zones.filter((z) => z.sections.some((s) => s.bag || s.seasons.length));
  if (!zones.length) return { kind: "none", note: "TPWD's county page lists no white-tailed deer season for this county." };
  if (zones.length > 1) return { kind: "split", note: zones.map(zoneNote).join(" | ") };
  const bag = zones[0].sections[0]?.bag;
  if (!bag) throw new Error(`Deer zone without a bag limit: ${JSON.stringify(zones[0]).slice(0, 200)}`);
  return { kind: "bag", bag: normalizeBag(bag), note: zoneNote(zones[0]) };
}

export default function build() {
  const raw = latestRaw(ID);
  const snap = JSON.parse(raw.text);
  const asOf = raw.date;
  const counties = {};
  const bags = new Map();
  const rows = [];
  for (const [fips, lines] of Object.entries(snap.counties)) {
    if (!BY_FIPS.has(fips) || !fips.startsWith("48")) throw new Error(`Not a Texas county FIPS: ${fips}`);
    const c = classify(parseSpecies(lines));
    if (c.kind === "bag") bags.set(c.bag.code, c.bag);
    rows.push([fips, c]);
  }
  // Category order: most deer first, then most bucks, then most antlerless.
  const bagCats = [...bags.values()]
    .sort((x, y) => y.n - x.n || y.b - x.b || y.a - x.a)
    .map((b, i) => ({ code: b.code, label: b.label, color: PALETTE[i] }));
  if (bagCats.length > PALETTE.length || bagCats.length + 2 > 10)
    throw new Error(`Too many distinct deer bag limits (${bagCats.length}); the legend allows at most 8. Review TPWD wording.`);
  for (const [fips, c] of rows) {
    counties[fips] = {
      code: c.kind === "bag" ? c.bag.code : c.kind,
      note: `${regYear(snap.seasonYear).long} season: ${c.note}`,
      confidence: "official",
      source: SOURCE_KEY,
      updated: asOf,
    };
  }
  const used = new Set(Object.values(counties).map((r) => r.code));
  return {
    id: ID,
    title: `Texas white-tailed deer (${regYear(snap.seasonYear).short})`,
    group: "Land, rules and risk",
    asOf,
    refresh: "annual",
    description: `${regYear(snap.seasonYear).long} regulation year. White-tailed deer bag limit for each Texas county from the TPWD Outdoor Annual county pages; tap a county for its zone, seasons and dates. Checked weekly for changes.`,
    coverageNote: "Texas only. Seasons can change; always check the TPWD Outdoor Annual for your county before hunting. Not legal advice.",
    categories: [...bagCats, SPLIT, NONE].filter((c) => used.has(c.code)),
    counties,
    points: [],
    sources: { [SOURCE_KEY]: sourceEntry(snap.seasonYear, raw.retrieved ?? raw.date) },
  };
}
