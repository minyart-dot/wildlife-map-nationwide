#!/usr/bin/env node
// One-off: create the first raw snapshots for tx_deer, tx_turkey and tx_dove from the research
// crawl of TPWD county pages (research/tpwd/counties/<fips>.txt, fetched 2026-11-27), because the
// container that added these layers had no internet access. Builds exactly what fetchSource()
// would save. Later snapshots come from `node pipeline/fetch.mjs tx_deer tx_turkey tx_dove`.
//   node scripts/bootstrap-tpwd.mjs
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { saveRaw } from "../pipeline/lib/raw.mjs";
import { PAGE_BASE, snapshotFor } from "../pipeline/lib/tpwd.mjs";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "research", "tpwd", "counties");
const pages = new Map();
for (const f of readdirSync(dir).filter((f) => /^48\d{3}\.txt$/.test(f)).sort()) {
  const [first, ...rest] = readFileSync(join(dir, f), "utf8").split("\n");
  if (!first.startsWith("URL: " + PAGE_BASE)) throw new Error(`${f}: unexpected first line ${first}`);
  pages.set(f.slice(0, 5), { url: first.slice(5), text: rest.join("\n").trim() });
}
if (pages.size < 250) throw new Error(`only ${pages.size} research pages`);

for (const [id, species] of [["tx_deer", "White-tailed Deer"], ["tx_turkey", "Wild Turkey"], ["tx_dove", "Dove"]]) {
  const snap = snapshotFor(species, pages);
  const r = saveRaw(id, Buffer.from(JSON.stringify(snap) + "\n"), {
    ext: "json",
    url: `${PAGE_BASE}<county>`,
    date: "2026-11-27",
    keep: 26,
    meta: { retrieved: "2026-11-27", from: "research crawl", seasonYear: snap.seasonYear, pages: Object.keys(snap.counties).length },
  });
  console.log(`${id}: ${r.changed ? "saved" : "unchanged"} ${r.file}`);
}
