// Endangered & threatened species — number of ESA-listed species (Endangered + Threatened) whose
// CURRENT RANGE includes each county. Refreshed monthly.
//
// Source: U.S. Fish and Wildlife Service, ECOS (Environmental Conservation Online System),
// "pullreports" species export with the child table /species/current_range_county (U.S. government
// work, public domain). fetchSource() pages through the JSON export and stores a compact CSV
// (fips,status,common_name,scientific_name,species_url) — the smallest form that still proves every
// count. build() reads only the latest stored CSV.
//
// Accuracy: ECOS covers the whole U.S., so a county with no rows is a real "none listed in ECOS"
// (label says exactly that, never "absent") — but only if the snapshot is complete; otherwise the
// build throws instead of publishing a map full of false zeros.
import { COUNTIES, BY_FIPS } from "../lib/counties.mjs";
import { download as httpDownload, latestRaw, parseCsv, saveRaw, today } from "../lib/raw.mjs";

export const API = "https://ecos.fws.gov/ecp/pullreports/catalog/species/report/species/export";
export const COUNTY_REPORT = "https://ecos.fws.gov/ecp/report/species-listings-by-current-range-county";
const COLUMNS = "/species@cn,sn,status,listing_date;/species/current_range_county@fips";
const FILTER = "/species@status in ('Endangered','Threatened')";
const STATUSES = ["Endangered", "Threatened"];
const PAGE_SIZE = 5000;
const MIN_COUNTIES_WITH_SPECIES = 1000;
const SRC = "ecos-range-county";

// U.S. territories are in ECOS but not on this map (50 states + DC).
const TERRITORIES = new Set(["60", "66", "69", "72", "78"]);
// Pre-2022 Connecticut counties: don't line up with the 9 planning regions (see CLAUDE.md).
const OLD_CT = /^090(0[1-9]|1[0-5])$/;
// Retired county codes. 1:1 renames/merges are safe to carry over; splits are not.
const RENAMED = {
  "46113": "46102", // Shannon County SD → Oglala Lakota County (2015)
  "02270": "02158", // Wade Hampton AK → Kusilvak Census Area (2015)
  "51515": "51019", // Bedford city VA merged into Bedford County (2013); the city lay inside the county
};
const SPLIT = { "02261": ["02063", "02066"] }; // Valdez-Cordova AK → Chugach + Copper River (2019)

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

export function exportUrl({ limit, offset } = {}) {
  const p = new URLSearchParams({ format: "json", columns: COLUMNS, filter: FILTER });
  if (limit !== undefined) p.set("limit", String(limit));
  if (offset !== undefined) p.set("offset", String(offset));
  return `${API}?${p}`;
}

/** A cell is a string, null, or {value, url}. */
const cellValue = (c) => (c && typeof c === "object" ? c.value ?? null : c ?? null);
const cellUrl = (c) => (c && typeof c === "object" ? c.url ?? null : null);

/**
 * Page through the export. `download(url)` returns a Buffer (injectable for tests).
 * Throws unless the number of rows received equals meta.totalCount.
 * @returns {Promise<{ columns: object[], rows: unknown[][], totalCount: number }>}
 */
export async function fetchAllRows({ download = (u) => httpDownload(u, { accept: "application/json" }), pageSize = PAGE_SIZE, sleep = sleepMs, maxPages = 200 } = {}) {
  const rows = [];
  let totalCount, columns, firstRow;
  for (let page = 0; page < maxPages; page++) {
    if (page > 0) await sleep(1100); // ≤ 1 request per second
    const url = exportUrl({ limit: pageSize, offset: rows.length });
    const text = (await download(url)).toString("utf8");
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(`ECOS export did not return JSON (page ${page + 1}): ${text.slice(0, 200)}`);
    }
    if (!body || !Array.isArray(body.data) || typeof body.meta?.totalCount !== "number") {
      throw new Error(`ECOS export format changed (page ${page + 1}): ${text.slice(0, 200)}`);
    }
    if (page === 0) {
      totalCount = body.meta.totalCount;
      columns = body.meta.columns ?? [];
      firstRow = JSON.stringify(body.data[0] ?? null);
    } else {
      if (body.meta.totalCount !== totalCount) throw new Error(`ECOS totalCount changed while paging (${totalCount} → ${body.meta.totalCount}); try again later`);
      if (body.data.length && JSON.stringify(body.data[0]) === firstRow) {
        throw new Error("ECOS returned the first page again: the `offset` paging parameter seems to be ignored");
      }
    }
    rows.push(...body.data);
    if (rows.length >= totalCount) break;
    if (body.data.length === 0) break; // ran out before totalCount — reported below
  }
  if (rows.length !== totalCount) {
    throw new Error(`ECOS export incomplete: received ${rows.length} rows, meta.totalCount is ${totalCount}`);
  }
  return { columns, rows, totalCount };
}

/** Map export rows to records using meta.columns ids (falls back to the requested order). */
export function toRecords(columns, rows) {
  const want = ["cn", "sn", "status", "listing_date", "fips"];
  const idx = Object.fromEntries(want.map((id, i) => {
    const j = columns.findIndex((c) => c?.id === id);
    return [id, columns.length ? j : i];
  }));
  for (const id of ["sn", "status", "fips"]) {
    if (idx[id] < 0) throw new Error(`ECOS export is missing column "${id}" (got ${columns.map((c) => c?.id).join(", ")})`);
  }
  const out = [];
  let droppedNoFips = 0, droppedStatus = 0;
  for (const r of rows) {
    const rawFips = cellValue(r[idx.fips]);
    const fips = rawFips === null ? "" : String(rawFips).trim();
    if (!fips) { droppedNoFips++; continue; }
    if (!/^\d{1,5}$/.test(fips)) throw new Error(`ECOS returned a malformed county FIPS: ${JSON.stringify(rawFips)}`);
    const status = String(cellValue(r[idx.status]) ?? "").trim();
    if (!STATUSES.includes(status)) { droppedStatus++; continue; } // the filter should make this 0
    out.push({
      fips: fips.padStart(5, "0"),
      status,
      common_name: String(cellValue(idx.cn >= 0 ? r[idx.cn] : null) ?? "").trim(),
      scientific_name: String(cellValue(r[idx.sn]) ?? "").trim(),
      species_url: String(cellUrl(r[idx.sn]) ?? "").trim(),
    });
  }
  return { records: out, droppedNoFips, droppedStatus };
}

const CSV_COLS = ["fips", "status", "common_name", "scientific_name", "species_url"];
const csvField = (s) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Deterministic CSV: sorted by fips, then name, then the rest; exact duplicate rows removed. */
export function toCsv(records) {
  const key = (r) => [r.fips, (r.common_name || r.scientific_name).toLowerCase(), r.scientific_name, r.status, r.species_url, r.common_name];
  const cmp = (a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    return 0;
  };
  const lines = records.slice().sort(cmp).map((r) => CSV_COLS.map((k) => csvField(r[k] ?? "")).join(","));
  return [CSV_COLS.join(","), ...lines.filter((l, i) => l !== lines[i - 1])].join("\n") + "\n";
}

export async function fetchSource({ download, sleep } = {}) {
  const { columns, rows, totalCount } = await fetchAllRows({ ...(download && { download }), ...(sleep && { sleep }) });
  const { records, droppedNoFips, droppedStatus } = toRecords(columns, rows);
  const csv = toCsv(records);
  const rowsKept = csv.trim().split("\n").length - 1;
  return saveRaw("endangered", Buffer.from(csv), {
    ext: "csv",
    url: exportUrl(),
    keep: 24,
    meta: { retrieved: today(), totalCount, rowsReceived: rows.length, rowsKept, droppedNoFips, droppedStatus },
  });
}

/** Category for a species count. */
export const BINS = [
  { code: "21+", min: 21, label: "21 or more listed species", color: "#253494" },
  { code: "11-20", min: 11, label: "11–20 listed species", color: "#2C7FB8" },
  { code: "6-10", min: 6, label: "6–10 listed species", color: "#41B6C4" },
  { code: "3-5", min: 3, label: "3–5 listed species", color: "#7FCDBB" },
  { code: "1-2", min: 1, label: "1–2 listed species", color: "#C7E9B4" },
  { code: "0", min: 0, label: "None listed in ECOS for this county", color: "neutral" },
];
export const binFor = (n) => BINS.find((b) => n >= b.min).code;

/**
 * Distinct species per county from snapshot rows. A species appearing twice in a county (e.g. two
 * listed populations) counts once, as Endangered if any of its rows says Endangered.
 * @returns {{ byCounty: Map<string, Map<string, {name: string, status: string, range: number}>>, ctOld: string[], territories: number, split: string[] }}
 * (`range` = number of mapped counties in the species' current range, used to pick local examples)
 */
export function countSpecies(rows) {
  const byCounty = new Map();
  const unknown = [], ctOld = new Set(), split = new Set();
  let territories = 0;
  for (const r of rows) {
    let fips = r.fips.padStart(5, "0");
    if (!STATUSES.includes(r.status)) throw new Error(`Unexpected status "${r.status}" in the ECOS snapshot`);
    if (RENAMED[fips]) fips = RENAMED[fips];
    if (!BY_FIPS.has(fips)) {
      if (TERRITORIES.has(fips.slice(0, 2))) territories++;
      else if (OLD_CT.test(fips)) ctOld.add(fips);
      else if (SPLIT[fips]) split.add(fips);
      else unknown.push(fips);
      continue;
    }
    const key = r.species_url || r.scientific_name || r.common_name;
    if (!key) throw new Error(`ECOS row for ${fips} has no species name`);
    if (!byCounty.has(fips)) byCounty.set(fips, new Map());
    const m = byCounty.get(fips);
    const prev = m.get(key);
    if (!prev || (prev.status !== "Endangered" && r.status === "Endangered")) {
      // ECOS uses "[no common name] Beetle" for species without one; the scientific name reads better.
      const common = /^\[no common name\]/i.test(r.common_name) ? "" : r.common_name;
      m.set(key, { name: common || r.scientific_name, status: r.status });
    }
  }
  const range = new Map();
  for (const m of byCounty.values()) for (const k of m.keys()) range.set(k, (range.get(k) ?? 0) + 1);
  for (const m of byCounty.values()) for (const [k, v] of m) v.range = range.get(k);
  if (unknown.length) throw new Error(`ECOS county FIPS not in the Census reference: ${[...new Set(unknown)].sort().join(", ")}`);
  return { byCounty, ctOld: [...ctOld].sort(), territories, split: [...split].sort() };
}

/** "5 listed: 3 endangered, 2 threatened — e.g. A, B, C, …" */
export function noteFor(species) {
  const list = [...species.values()];
  const e = list.filter((s) => s.status === "Endangered").length;
  const t = list.length - e;
  const parts = [e && `${e} endangered`, t && `${t} threatened`].filter(Boolean).join(", ");
  // Examples: the most local species first (smallest current range), then alphabetical.
  const names = list
    .slice()
    .sort((a, b) => (a.range ?? 0) - (b.range ?? 0) || a.name.localeCompare(b.name, "en"))
    .map((s) => s.name);
  const shown = names.slice(0, 3);
  const ex = list.length > 3 ? `e.g. ${shown.join(", ")}, …` : shown.join(", ");
  return `${list.length} listed: ${parts} — ${ex}`;
}

/** Build the layer from a snapshot object as returned by latestRaw(). Exported for tests. */
export function buildFrom(raw) {
  const rows = parseCsv(raw.text);
  if (typeof raw.totalCount !== "number" || raw.rowsReceived !== raw.totalCount) {
    throw new Error(`ECOS snapshot ${raw.file} looks incomplete: received ${raw.rowsReceived} of ${raw.totalCount} rows`);
  }
  if (typeof raw.rowsKept === "number" && rows.length !== raw.rowsKept) {
    throw new Error(`ECOS snapshot ${raw.file} has ${rows.length} rows, index.json says ${raw.rowsKept}`);
  }
  const asOf = raw.retrieved ?? raw.date;
  const { byCounty, ctOld, split } = countSpecies(rows);
  if (byCounty.size < MIN_COUNTIES_WITH_SPECIES) {
    throw new Error(`ECOS snapshot has listed species in only ${byCounty.size} counties (expected ≥ ${MIN_COUNTIES_WITH_SPECIES}); refusing to publish false zeros`);
  }

  // Counties whose data may sit under a retired code get No data instead of a guessed zero.
  const noData = new Set();
  if (ctOld.length) for (const c of COUNTIES) if (c.st === "CT") noData.add(c.fips);
  for (const old of split) for (const f of SPLIT[old]) if (!byCounty.has(f)) noData.add(f);

  const counties = {};
  for (const c of COUNTIES) {
    if (noData.has(c.fips)) continue;
    const species = byCounty.get(c.fips);
    const n = species?.size ?? 0;
    counties[c.fips] = {
      code: binFor(n),
      note: n ? noteFor(species) : "ECOS lists no endangered or threatened species whose current range includes this county.",
      confidence: "official",
      source: SRC,
      updated: asOf,
    };
  }

  const notes = [];
  if (ctOld.length) notes.push("Connecticut shows No data: ECOS lists its 8 former counties, which don't match the 9 planning regions used since 2022.");
  if (split.length) notes.push("Chugach and Copper River (Alaska) show No data where ECOS still uses the former Valdez-Cordova Census Area.");

  return {
    id: "endangered",
    title: "Endangered & threatened species",
    group: "Land, rules and risk",
    asOf,
    refresh: "quarterly",
    description: "Number of species listed under the Endangered Species Act (endangered or threatened) whose current range includes the county, from the U.S. Fish and Wildlife Service. Tap a county for a few examples; the full list for each county is on ECOS.",
    coverageNote: notes.length ? notes.join(" ") : undefined,
    categories: BINS.map(({ code, label, color }) => ({ code, label, color })),
    counties,
    points: [],
    sources: {
      [SRC]: {
        title: "U.S. Fish and Wildlife Service, ECOS — species by current range county",
        url: COUNTY_REPORT,
        retrieved: asOf,
      },
    },
  };
}

export default function build() {
  return buildFrom(latestRaw("endangered"));
}
