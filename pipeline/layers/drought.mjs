// Drought — U.S. Drought Monitor (USDM) county statistics, refreshed weekly.
//
// Source: USDM Data Services, "Drought Severity Statistics by Area Percent", categorical
// (statisticsType=2: share of each county's area in exactly None / D0 / D1 / D2 / D3 / D4).
// The API answers one state per request, so fetch() asks for each state and stores one combined
// CSV per weekly map. build() reads only the latest stored CSV.
//
// Map rule (stated in the legend): each county shows the most severe level that covers at least
// half of its area, counting that level or worse. The details panel note gives the full breakdown.
import { COUNTIES, BY_FIPS } from "../lib/counties.mjs";
import { download, latestRaw, parseCsv, saveRaw, today } from "../lib/raw.mjs";

const API = "https://usdmdataservices.unl.edu/api/CountyStatistics/GetDroughtSeverityStatisticsByAreaPercent";
const LEVELS = ["D0", "D1", "D2", "D3", "D4"];
const STATES = [...new Set(COUNTIES.map((c) => c.st))];

const mdY = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
};

export async function fetchSource() {
  // Ask for the last 14 days and keep the newest weekly map (maps are dated Tuesdays, released Thursdays).
  const end = today();
  const start = new Date(Date.parse(end) - 13 * 86_400_000).toISOString().slice(0, 10);
  const rows = [];
  let header = null;
  for (const st of STATES) {
    const url = `${API}?aoi=${st}&startdate=${mdY(start)}&enddate=${mdY(end)}&statisticsType=2`;
    const text = (await download(url, { accept: "text/csv" })).toString("utf8").trim();
    if (!text) throw new Error(`USDM returned no rows for ${st}`);
    const [h, ...lines] = text.split(/\r?\n/);
    header ??= h;
    if (h !== header) throw new Error(`USDM CSV header changed for ${st}: ${h}`);
    rows.push(...lines);
    await new Promise((r) => setTimeout(r, 250)); // be polite
  }
  // Keep only the newest map date present for every state.
  const mapDates = new Map();
  for (const line of rows) {
    const [mapDate, fips] = line.split(",");
    if (!mapDates.has(mapDate)) mapDates.set(mapDate, new Set());
    mapDates.get(mapDate).add(fips.slice(0, 2));
  }
  const newest = [...mapDates.keys()].sort().reverse().find((d) => mapDates.get(d).size >= STATES.length - 1);
  if (!newest) throw new Error("No USDM map date covers every state");
  const keep = rows.filter((l) => l.startsWith(newest + ","));
  const iso = `${newest.slice(0, 4)}-${newest.slice(4, 6)}-${newest.slice(6, 8)}`;
  return saveRaw("drought", Buffer.from([header, ...keep].join("\n") + "\n"), {
    ext: "csv",
    url: `${API}?aoi=<each state>&statisticsType=2`,
    date: iso,
    keep: 26,
    meta: { mapDate: iso, retrieved: today() },
  });
}

export default function build() {
  const raw = latestRaw("drought");
  const rows = parseCsv(raw.text);
  const mapDate = raw.mapDate ?? raw.date;
  const src = `usdm-${mapDate}`;

  const counties = {};
  const unknown = [];
  for (const r of rows) {
    const fips = r.FIPS.padStart(5, "0");
    if (!BY_FIPS.has(fips)) {
      unknown.push(`${fips} ${r.County}, ${r.State}`);
      continue;
    }
    const pct = Object.fromEntries(LEVELS.map((l) => [l, Number(r[l]) || 0]));
    // Cumulative "this level or worse"
    const cum = {};
    let run = 0;
    for (const l of [...LEVELS].reverse()) {
      run += pct[l];
      cum[l] = Math.min(100, run);
    }
    const level = [...LEVELS].reverse().find((l) => cum[l] >= 50);
    const fmt = (n) => (n === 0 ? "0" : n >= 99.95 ? "100" : n < 0.05 ? "<0.1" : n.toFixed(n >= 10 ? 0 : 1));
    counties[fips] = {
      code: level ? level.toLowerCase() : "none",
      note: `Area in D0+ ${fmt(cum.D0)}% · D1+ ${fmt(cum.D1)}% · D2+ ${fmt(cum.D2)}% · D3+ ${fmt(cum.D3)}% · D4 ${fmt(cum.D4)}%`,
      confidence: "official",
      source: src,
      updated: mapDate,
    };
  }

  // Connecticut changed from 8 counties to 9 planning regions in 2022. If USDM still reports the
  // old counties, those rows can't be placed on the new map, so CT shows "No data" (never guessed).
  const ctOld = unknown.filter((u) => u.startsWith("090"));
  const other = unknown.filter((u) => !u.startsWith("090"));
  if (other.length) throw new Error(`USDM county FIPS not in the Census reference: ${other.join("; ")}`);
  const missing = COUNTIES.filter((c) => !counties[c.fips]).length;
  if (missing > 40) throw new Error(`USDM data is missing ${missing} counties; refusing to publish a partial map`);

  return {
    id: "drought",
    title: "Drought",
    group: "Land, rules and risk",
    asOf: mapDate,
    refresh: "weekly",
    description: "U.S. Drought Monitor, weekly. Each county shows the most severe level covering at least half its area (that level or worse). Tap a county for the share of its area at each level (D0+ = abnormally dry or worse).",
    coverageNote: ctOld.length
      ? "Connecticut shows No data: the Drought Monitor still reports its 8 former counties, which don't match the 9 planning regions used since 2022."
      : undefined,
    categories: [
      { code: "d4", label: "D4 Exceptional drought", color: "#730000" },
      { code: "d3", label: "D3 Extreme drought", color: "#E60000" },
      { code: "d2", label: "D2 Severe drought", color: "#FFAA00" },
      { code: "d1", label: "D1 Moderate drought", color: "#FCD37F" },
      { code: "d0", label: "D0 Abnormally dry", color: "#FFFF00" },
      { code: "none", label: "Less than half the county abnormally dry", color: "neutral" },
    ],
    counties,
    points: [],
    sources: {
      [src]: {
        title: `U.S. Drought Monitor county statistics (categorical), map of ${mapDate}. National Drought Mitigation Center, USDA, NOAA.`,
        url: "https://droughtmonitor.unl.edu/DmData/DataDownload.aspx",
        retrieved: raw.retrieved ?? raw.date,
      },
    },
  };
}

