// Lyme disease — reported cases per 100,000 people by county (CDC), refreshed yearly.
//
// Sources (U.S. government works, public domain):
//  - CDC "Lyme disease public use aggregated data with geography, 2022-2023" (data.cdc.gov x5j9-wybp):
//    rows of FIPS / state / year / case status / sex / age / frequency. Small counts are
//    suppressed (FIPS = "Suppressed" or "Unknown"), so only ~700 counties have a published count.
//  - U.S. Census Bureau county population estimates (co-est2024-alldata.csv) for the rates.
// fetchSource stores one compact JSON: per-county case sums by year and status + populations.
//
// Rules: counties with no published county count show "No data" (never "0" — absence from a
// suppressed public-use file is not zero cases). CDC changed the national case definition in 2022
// (high- vs low-incidence jurisdictions), so rates are not comparable with older years.
import { BY_FIPS } from "../lib/counties.mjs";
import { download, latestRaw, parseCsv, saveRaw, today } from "../lib/raw.mjs";

const DATASET = "x5j9-wybp";
const CDC_API = `https://data.cdc.gov/resource/${DATASET}.csv`;
const CDC_META = `https://data.cdc.gov/api/views/${DATASET}.json`;
const CDC_PAGE = `https://data.cdc.gov/d/${DATASET}`;
const POP = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/counties/totals/co-est2024-alldata.csv";

export async function fetchSource() {
  const meta = JSON.parse((await download(CDC_META)).toString("utf8"));
  const q = new URLSearchParams({
    $select: "fips,year,case_status,sum(frequency) as cases",
    $group: "fips,year,case_status",
    $order: "fips,year,case_status",
    $limit: "50000",
  });
  const cdc = parseCsv((await download(`${CDC_API}?${q}`, { accept: "text/csv" })).toString("utf8"));
  if (cdc.length >= 50000) throw new Error("CDC result hit the row limit; add paging");
  const cases = {};
  for (const r of cdc) {
    if (!/^\d{4,5}$/.test(r.fips)) continue; // "Suppressed" / "Unknown"
    const fips = r.fips.padStart(5, "0");
    const n = Number(r.cases);
    if (!Number.isFinite(n)) throw new Error(`Bad case count for ${fips}: ${r.cases}`);
    ((cases[fips] ??= {})[r.year] ??= {})[r.case_status] = n;
  }

  const popRows = parseCsv((await download(POP)).toString("latin1"));
  const population = {};
  for (const r of popRows) {
    if (r.SUMLEV !== "050") continue;
    population[r.STATE.padStart(2, "0") + r.COUNTY.padStart(3, "0")] = { 2022: Number(r.POPESTIMATE2022), 2023: Number(r.POPESTIMATE2023) };
  }
  if (Object.keys(population).length < 3100) throw new Error("Census population file looks incomplete");

  const updated = meta.rowsUpdatedAt ? new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10) : today();
  const body = JSON.stringify({ dataset: DATASET, name: meta.name, updated, years: [2022, 2023], cases, population });
  return saveRaw("lyme", Buffer.from(body), { ext: "json", url: `${CDC_API} + ${POP}`, date: updated, keep: 10, meta: { retrieved: today(), cdcUpdated: updated } });
}

const BINS = [
  { code: "r250", min: 250, label: "250 or more per 100,000", color: "#54278F" },
  { code: "r100", min: 100, label: "100–249 per 100,000", color: "#756BB1" },
  { code: "r25", min: 25, label: "25–99 per 100,000", color: "#9E9AC8" },
  { code: "r5", min: 5, label: "5–24 per 100,000", color: "#CBC9E2" },
  { code: "r0", min: 0, label: "Under 5 per 100,000", color: "#F2F0F7" },
];
export const binFor = (rate) => BINS.find((b) => rate >= b.min).code;

/** Build from a parsed snapshot object (exported for tests). */
export function buildFrom(snap, retrieved) {
  const src = "cdc-lyme";
  const counties = {};
  const skippedCT = [];
  for (const [fips, byYear] of Object.entries(snap.cases)) {
    if (!BY_FIPS.has(fips)) {
      if (/^090(0[1-9]|1[0-5])$/.test(fips)) { skippedCT.push(fips); continue; }
      if (/^(60|66|69|72|78)/.test(fips)) continue; // territories: not on the map
      throw new Error(`CDC Lyme FIPS not in the Census reference: ${fips}`);
    }
    const pop = snap.population[fips];
    if (!pop) throw new Error(`No population for ${fips}`);
    // Connecticut's planning regions only exist from 2023 (CDC used the old counties for 2022),
    // so average them over the years they appear in; everywhere else use every year (a missing
    // year means a suppressed small count, which is closer to 0 than to the other year's count).
    const years = /^091/.test(fips) ? snap.years.filter((y) => byYear[y]) : snap.years;
    const total = (y) => Object.values(byYear[y] ?? {}).reduce((a, b) => a + b, 0);
    const confirmed = years.reduce((a, y) => a + (byYear[y]?.Confirmed ?? 0), 0);
    const all = years.reduce((a, y) => a + total(y), 0);
    const avgCases = all / years.length;
    const avgPop = years.reduce((a, y) => a + (pop[y] || 0), 0) / years.length;
    if (!(avgPop > 0)) continue;
    const rate = (avgCases / avgPop) * 100000;
    counties[fips] = {
      code: binFor(rate),
      note:
        `${rate >= 10 ? Math.round(rate) : rate.toFixed(1)} per 100,000 a year · ${Math.round(avgCases)} cases/yr on average in ${years.join("–")}` +
        (confirmed === 0
          ? " (all reported as probable, as high-incidence states do since 2022)"
          : ` (${confirmed} confirmed, ${all - confirmed} probable in total)`),
      confidence: "official",
      source: src,
      updated: snap.updated,
    };
  }
  if (Object.keys(counties).length < 300) throw new Error(`Only ${Object.keys(counties).length} counties with Lyme counts; refusing to publish`);

  return {
    id: "lyme",
    title: "Lyme disease",
    group: "Pests and disease",
    asOf: snap.updated,
    refresh: "annual",
    description: `Reported Lyme disease cases (confirmed + probable) per 100,000 people per year, ${snap.years.join("–")}, from CDC county public-use data. Counties without a published count show No data.`,
    coverageNote:
      "CDC hides small county counts, and since a 2022 change in the case definition many lower-incidence states report few cases, so a county with No data may still have Lyme. Not comparable with years before 2022." +
      (skippedCT.length ? " Connecticut uses 2023 only: CDC reported its 8 former counties for 2022, which don't match the 9 planning regions." : ""),
    categories: BINS.map(({ code, label, color }) => ({ code, label, color })),
    counties,
    points: [],
    sources: {
      [src]: {
        title: `CDC, ${snap.name ?? "Lyme disease public use aggregated data with geography"}; U.S. Census Bureau county population estimates (Vintage 2024)`,
        url: CDC_PAGE,
        retrieved,
      },
    },
  };
}

export default function build() {
  const raw = latestRaw("lyme");
  return buildFrom(JSON.parse(raw.text), raw.retrieved ?? raw.date);
}
