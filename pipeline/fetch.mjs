#!/usr/bin/env node
// Download fresh source data for automated layers (layers exporting fetchSource) into
// pipeline/raw/<id>/ (see lib/raw.mjs).
//   node pipeline/fetch.mjs drought cwd     fetch these layers
//   node pipeline/fetch.mjs --all           every layer that has a fetchSource() export
// Then `node pipeline/run.mjs <ids> --review` rebuilds them and writes data/review.json.
// Exit code 0 even when nothing changed; prints CHANGED=<ids> for the workflow.
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const all = readdirSync(join(here, "layers")).filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4));
const ids = args.includes("--all") ? all : args.filter((a) => !a.startsWith("--"));

const changed = [];
let failed = false;
for (const id of ids) {
  const mod = await import(pathToFileURL(join(here, "layers", `${id}.mjs`)).href);
  if (typeof mod.fetchSource !== "function") {
    if (!args.includes("--all")) console.log(`- ${id}: no automated source (seed layer)`);
    continue;
  }
  try {
    const r = await mod.fetchSource();
    console.log(`${r.changed ? "↻" : "="} ${id}: ${r.changed ? "new snapshot " + r.file : "source unchanged"}`);
    if (r.changed) changed.push(id);
  } catch (e) {
    console.error(`✗ ${id}: fetch failed: ${e.message}`);
    failed = true;
  }
}
console.log(`CHANGED=${changed.join(" ")}`);
process.exit(failed ? 1 : 0);
