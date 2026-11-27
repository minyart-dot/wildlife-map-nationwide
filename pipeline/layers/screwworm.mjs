// New World screwworm — Texas counties with a TAHC-designated Infested Zone. Checked daily.
//
// Source: Texas Animal Health Commission, New World Screwworm page. The page carries an official
// notice: "...an established New World Screwworm Infested Zone in parts of the following Texas
// counties: A, B, C." plus a dated list of Executive Director Orders. fetch stores just those two
// pieces as text (so the snapshot changes only when the official list or orders change).
//
// Coverage: Texas only. Other states show No data (not "none") until a source is added.
import { countiesInState, fipsForAll } from "../lib/counties.mjs";
import { download, latestRaw, saveRaw, today } from "../lib/raw.mjs";

const PAGE = "https://www.tahc.texas.gov/emergency/nws.html";
// TAHC's interactive zone map (exact zone lines) is linked from PAGE; a zone-outline overlay can be
// built later from TAHC's public "NWS Zones and Areas" feature service.

const text = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8212;/g, "—")
    .replace(/\s+/g, " ");

const NOTICE = /Infested Zone in parts of the following Texas counties:\s*([^.]+)\./i;
const ORDER = /\b(\d{1,2}\/\d{1,2}) (TAHC [^]*?Executive Director Order - [^]*?Count(?:y|ies))/g;

/** Pull the notice county names and the order list out of the page text. Exported for tests. */
export function parsePage(pageText) {
  const m = NOTICE.exec(pageText);
  if (!m) throw new Error("TAHC page format changed: infested-zone notice not found");
  const names = m[1]
    .split(",")
    .map((s) => s.replace(/^\s*and\s+/i, "").trim())
    .filter(Boolean);
  const orders = [...pageText.matchAll(ORDER)].map((o) => `${o[1]} ${o[2].trim()}`);
  return { names, orders };
}

export async function fetchSource() {
  const page = text((await download(PAGE)).toString("utf8"));
  const { names, orders } = parsePage(page);
  fipsForAll("TX", names); // fail now (not at build) if TAHC spells a county in a new way
  const year = today().slice(0, 4);
  const snapshot = [`NOTICE: ${names.join(", ")}`, ...orders.map((o) => `ORDER: ${o}`)].join("\n") + "\n";
  // Latest order date (MM/DD on the page; assume the current year, or last year for a December order seen in January).
  const latest = orders
    .map((o) => {
      const [mm, dd] = o.split(" ")[0].split("/").map(Number);
      const y = mm > new Date().getUTCMonth() + 1 ? Number(year) - 1 : Number(year);
      return `${y}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    })
    .sort()
    .pop();
  return saveRaw("screwworm", Buffer.from(snapshot), { ext: "txt", url: PAGE, keep: 120, meta: { latestOrder: latest ?? today(), retrieved: today() } });
}

export default function build() {
  const raw = latestRaw("screwworm");
  const lines = raw.text.trim().split("\n");
  const notice = lines.find((l) => l.startsWith("NOTICE: "))?.slice(8) ?? "";
  const names = notice.split(",").map((s) => s.trim()).filter(Boolean);
  const orders = lines.filter((l) => l.startsWith("ORDER: ")).map((l) => l.slice(7));
  const infested = new Set(fipsForAll("TX", names));
  const asOf = raw.latestOrder ?? raw.date;
  const src = "tahc-nws";

  const counties = {};
  for (const c of countiesInState("TX")) {
    const ordersHere = orders.filter((o) => o.includes(c.name)).slice(0, 3);
    counties[c.fips] = infested.has(c.fips)
      ? {
          code: "z",
          note: `TAHC lists an Infested Zone in part of this county; animal movement out of the zone needs TAHC authorization. ${ordersHere.length ? "Recent orders: " + ordersHere.join("; ") + "." : ""}`.trim(),
          confidence: "official",
          source: src,
          updated: asOf,
        }
      : {
          code: "0",
          note: "Not on TAHC's current infested-zone list. Cases can occur outside listed zones; report suspected screwworm to TAHC.",
          confidence: "official",
          source: src,
          updated: asOf,
        };
  }

  return {
    id: "screwworm",
    title: "New World screwworm",
    group: "Pests and disease",
    asOf,
    refresh: "weekly",
    description: "Texas counties with a TAHC Infested Zone (usually only part of the county). Checked daily; the date shown is TAHC's latest order.",
    coverageNote: "Texas only (Texas Animal Health Commission). Other states show No data; check your state animal health agency and USDA APHIS.",
    categories: [
      { code: "z", label: "Infested zone in part of county", color: "#B4235A", pattern: "hatch" },
      { code: "0", label: "Not on TAHC's infested-zone list", color: "neutral" },
    ],
    counties,
    points: [],
    sources: {
      [src]: {
        title: "Texas Animal Health Commission, New World Screwworm: infested-zone notice and Executive Director Orders",
        url: PAGE,
        retrieved: raw.retrieved ?? raw.date,
      },
    },
  };
}
