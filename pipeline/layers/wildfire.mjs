// Wildfire risk to homes — USDA Forest Service "Wildfire Risk to Communities", county table.
// Checked weekly (with drought); the source is updated about once a year.
//
// Source: https://wildfirerisk.org/download/ links the current workbook,
// wp-content/uploads/YYYY/MM/wrc_download_YYYYMMDD.xlsx (U.S. government work, public domain;
// data: Scott et al., doi:10.2737/RDS-2020-0016-2). fetch finds the newest workbook, extracts the
// "Counties" sheet (all 16 columns) and stores just that as CSV, with the workbook's sha256 in the
// snapshot index. build() reads only the latest stored CSV.
//
// Map rule (stated in the legend): counties are banded by RISK_NATIONAL_RANK, the source's
// "Risk to Homes" percentile rank among U.S. counties. Bands are percentile ranges, not risk
// classes the source defines. The details panel note gives the exact ranks.
import { createHash } from "node:crypto";
import { BY_FIPS } from "../lib/counties.mjs";
import { download, latestRaw, parseCsv, saveRaw, today } from "../lib/raw.mjs";
import { readSheet } from "../lib/xlsx.mjs";

const PAGE = "https://wildfirerisk.org/download/";
const DOI = "https://doi.org/10.2737/RDS-2020-0016-2";
export const HEADER = [
  "GEOID", "GEOIDFQ", "STUSPS", "NAME", "STATE_NAME", "STATEFP", "COUNTYFP", "COUNTYNS", "TOTAL_BUILDINGS",
  "BUILDINGS_FRACTION_ME", "BUILDINGS_FRACTION_IE", "BUILDINGS_FRACTION_DE",
  "BP_STATE_RANK", "BP_NATIONAL_RANK", "RISK_STATE_RANK", "RISK_NATIONAL_RANK",
];
const MIN_COUNTIES = 3100;

/** Newest wrc_download_YYYYMMDD.xlsx linked from the download page HTML. Exported for tests. */
export function findWorkbook(html, base = PAGE) {
  const found = [...html.matchAll(/(?:href|src)\s*=\s*["']([^"']*wrc_download_(\d{8})\.xlsx)["']/gi)]
    .map((m) => ({ url: new URL(m[1].replace(/&amp;/g, "&"), base).href, stamp: m[2] }))
    .sort((a, b) => b.stamp.localeCompare(a.stamp));
  if (!found.length) throw new Error("wildfirerisk.org download page changed: no wrc_download_YYYYMMDD.xlsx link found");
  const s = found[0].stamp;
  return { url: found[0].url, date: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` };
}

/** County GEOID as a 5-digit FIPS string ("1001" → "01001"). Exported for tests. */
export function padGeoid(geoid, geoidfq) {
  const g = String(geoid ?? "").trim().replace(/\.0+$/, "");
  const fromFq = /(\d{5})$/.exec(String(geoidfq ?? "").trim())?.[1];
  if (/^\d{1,5}$/.test(g)) {
    const fips = g.padStart(5, "0");
    if (fromFq && fromFq !== fips) throw new Error(`GEOID ${geoid} and GEOIDFQ ${geoidfq} disagree`);
    return fips;
  }
  if (fromFq) return fromFq;
  throw new Error(`Bad county GEOID: ${geoid} / ${geoidfq}`);
}

export const BANDS = [
  { code: "p90", min: 0.9, label: "Top 10% nationally (90th–100th percentile)", color: "#7F0000" },
  { code: "p70", min: 0.7, label: "70th–90th percentile", color: "#D7301F" },
  { code: "p40", min: 0.4, label: "40th–70th percentile", color: "#FC8D59" },
  { code: "p0", min: 0, label: "Below 40th percentile", color: "#FDD49E" },
];

/** Band code for a 0–1 percentile rank, or null when the rank is missing/invalid. Exported for tests. */
export function band(rank) {
  if (rank === null || rank === undefined || rank === "") return null;
  const r = Number(rank);
  if (!Number.isFinite(r) || r < 0 || r > 1) return null;
  return BANDS.find((b) => r >= b.min).code;
}

/** 0.815 → "82nd" (whole percentile, English ordinal). */
export function ordinal(rank) {
  const n = Math.round(Number(rank) * 100);
  const suf = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] ?? "th";
  return `${n}${suf}`;
}

const num = (v) => (v === "" || v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v));

/** Short details-panel note for one county row. */
export function noteFor(r) {
  const parts = [`Risk to homes: ${ordinal(r.RISK_NATIONAL_RANK)} pct nationally`];
  if (num(r.RISK_STATE_RANK) !== null) parts[0] += `, ${ordinal(r.RISK_STATE_RANK)} in state`;
  if (num(r.BP_NATIONAL_RANK) !== null) parts.push(`Likelihood: ${ordinal(r.BP_NATIONAL_RANK)} pct`);
  const de = num(r.BUILDINGS_FRACTION_DE);
  if (de !== null) parts.push(`Buildings directly exposed: ${Math.round(de * 100)}%`);
  return parts.join(" · ");
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Counties sheet rows (header first) → CSV text. Checks the header. Exported for tests. */
export function countiesCsv(rows) {
  const head = (rows[0] ?? []).map((h) => String(h ?? "").trim());
  if (head.slice(0, HEADER.length).join(",") !== HEADER.join(","))
    throw new Error(`Counties sheet header changed: ${head.join(", ")}`);
  const body = rows.slice(1).filter((r) => r.some((v) => v !== null && v !== ""));
  return [HEADER, ...body.map((r) => HEADER.map((_, i) => r[i]))].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

export async function fetchSource() {
  const { url, date } = findWorkbook((await download(PAGE)).toString("utf8"));
  const xlsx = await download(url);
  const csv = countiesCsv(readSheet(xlsx, "Counties"));
  const rows = csv.split("\n").length - 2;
  if (rows < MIN_COUNTIES) throw new Error(`Counties sheet has only ${rows} rows; expected about 3,144`);
  return saveRaw("wildfire", Buffer.from(csv), {
    ext: "csv",
    url,
    date,
    keep: 10,
    meta: {
      sourceFile: url.split("/").pop(),
      sourceSha256: createHash("sha256").update(xlsx).digest("hex"),
      sourceDate: date,
      retrieved: today(),
    },
  });
}

export default function build() {
  const raw = latestRaw("wildfire");
  const rows = parseCsv(raw.text);
  const asOf = raw.sourceDate ?? raw.date;
  const src = "usfs-wrc";

  const counties = {};
  const unknown = [];
  const noRank = [];
  for (const r of rows) {
    const fips = padGeoid(r.GEOID, r.GEOIDFQ);
    if (!BY_FIPS.has(fips)) {
      unknown.push(`${fips} ${r.NAME}`);
      continue;
    }
    const code = band(r.RISK_NATIONAL_RANK);
    if (!code) {
      noRank.push(`${fips} ${r.NAME}`); // left out → "No data"
      continue;
    }
    counties[fips] = { code, note: noteFor(r), confidence: "official", source: src, updated: asOf };
  }

  // Connecticut changed from 8 counties to 9 planning regions in 2022. If the source still lists
  // the old counties (09001–09015), those rows can't be placed on the new map: CT shows "No data".
  const ctOld = unknown.filter((u) => /^090(0\d|1[0-5]) /.test(u));
  const other = unknown.filter((u) => !ctOld.includes(u));
  if (ctOld.length) console.warn(`  wildfire: skipped ${ctOld.length} pre-2022 Connecticut counties (${ctOld.map((u) => u.slice(0, 5)).join(", ")})`);
  if (noRank.length) console.warn(`  wildfire: ${noRank.length} counties have no risk rank (shown as No data): ${noRank.slice(0, 10).join("; ")}`);
  if (other.length) throw new Error(`Wildfire Risk county FIPS not in the Census reference: ${other.join("; ")}`);
  const n = Object.keys(counties).length;
  if (n < MIN_COUNTIES) throw new Error(`Only ${n} counties parsed from the Wildfire Risk table; refusing to publish a partial map`);

  return {
    id: "wildfire",
    title: "Wildfire risk to homes",
    group: "Land, rules and risk",
    asOf,
    refresh: "annual",
    description:
      "How a county's wildfire risk to homes compares with other U.S. counties (percentile rank), from the USDA Forest Service. It combines how likely and how intense wildfire is with where homes are. It is relative risk, not a forecast of fires this year. Tap a county for its national and state ranks.",
    coverageNote: ctOld.length
      ? "Connecticut shows No data: this source still reports its 8 former counties, which don't match the 9 planning regions used since 2022."
      : undefined,
    categories: BANDS.map(({ code, label, color }) => ({ code, label, color })),
    counties,
    points: [],
    sources: {
      [src]: {
        title: `USDA Forest Service, Wildfire Risk to Communities: county data (release of ${asOf}; data doi:10.2737/RDS-2020-0016-2, ${DOI})`,
        url: PAGE,
        retrieved: raw.retrieved ?? raw.date,
      },
    },
  };
}
