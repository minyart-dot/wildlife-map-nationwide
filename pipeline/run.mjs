#!/usr/bin/env node
// Build layer files into /data.
//   node pipeline/run.mjs            build every layer in pipeline/layers/
//   node pipeline/run.mjs feral_hogs build one layer
// Fails (exit 1) on any validation error. Flags large changes for human review.
import { readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validateLayer, diffLayer } from "./lib/validate.mjs";
import { readPublished, writeLayer } from "./lib/write.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "..", "data");
mkdirSync(dataDir, { recursive: true });

const wanted = process.argv.slice(2);
const ids = readdirSync(join(here, "layers"))
  .filter((f) => f.endsWith(".mjs"))
  .map((f) => f.replace(/\.mjs$/, ""))
  .filter((id) => wanted.length === 0 || wanted.includes(id));

let failed = false;
const report = [];
for (const id of ids) {
  const mod = await import(pathToFileURL(join(here, "layers", `${id}.mjs`)).href);
  let layer;
  try {
    layer = await mod.default();
  } catch (e) {
    console.error(`✗ ${id}: build failed\n${e.message}`);
    failed = true;
    continue;
  }
  if (layer.id !== id) {
    console.error(`✗ ${id}: layer.id "${layer.id}" must match the file name`);
    failed = true;
    continue;
  }
  const errs = validateLayer(layer);
  if (errs.length) {
    console.error(`✗ ${id}: ${errs.length} problem(s)\n  ` + errs.slice(0, 50).join("\n  "));
    failed = true;
    continue;
  }
  const d = diffLayer(readPublished(dataDir, id), layer);
  const { file, bytes } = writeLayer(dataDir, layer);
  const line = `${d.flagged ? "⚠" : "✓"} ${id}: ${Object.keys(layer.counties).length} counties, ${bytes} bytes → data/${file}` +
    ` (+${d.added.length} −${d.removed.length} ~${d.changed.length}${d.flagged ? `, ${(d.fraction * 100).toFixed(0)}% changed — needs review` : ""})`;
  console.log(line);
  report.push({ id, file, ...d, added: d.added.length, removed: d.removed.length, changed: d.changed.length });
}

// Machine-readable report for refresh PRs (Phase 5). Not committed.
writeFileSync(join(here, "last-run.json"), JSON.stringify(report, null, 2) + "\n");
process.exit(failed ? 1 : 0);
