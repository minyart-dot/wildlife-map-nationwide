#!/usr/bin/env node
// Build layer files into /data.
//   node pipeline/run.mjs                  build every layer in pipeline/layers/
//   node pipeline/run.mjs drought cwd      build some layers
//   node pipeline/run.mjs drought --review also write data/review/<id>.json (shown on /admin.html) and
//                                          pipeline/last-run.md (the refresh pull request text)
// Every build also updates data/changes/<id>.json (change history → RSS feeds at site build).
// Fails (exit 1) on any validation error. Flags large changes for human review.
// Layers with an automated source build from their latest snapshot in pipeline/raw/; a layer
// with no snapshot yet is skipped with a warning (run pipeline/fetch.mjs first).
import { readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validateLayer, diffLayer } from "./lib/validate.mjs";
import { readPublished, writeLayer } from "./lib/write.mjs";
import { NoSnapshotError } from "./lib/raw.mjs";
import { BY_FIPS } from "./lib/counties.mjs";
import { recordChanges } from "./lib/changes.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "..", "data");
mkdirSync(dataDir, { recursive: true });

const args = process.argv.slice(2);
const review = args.includes("--review");
const wanted = args.filter((a) => !a.startsWith("--"));
const ids = readdirSync(join(here, "layers"))
  .filter((f) => f.endsWith(".mjs"))
  .map((f) => f.replace(/\.mjs$/, ""))
  .filter((id) => wanted.length === 0 || wanted.includes(id));

const label = (layer, code) => layer?.categories.find((c) => c.code === code)?.label ?? code;
const place = (fips) => {
  const c = BY_FIPS.get(fips);
  return c ? { fips, county: c.full, st: c.st } : { fips, county: "?", st: "?" };
};

let failed = false;
const report = [];
for (const id of ids) {
  const mod = await import(pathToFileURL(join(here, "layers", `${id}.mjs`)).href);
  let layer;
  try {
    layer = await mod.default();
  } catch (e) {
    if (e instanceof NoSnapshotError) {
      console.warn(`… ${id}: skipped (${e.message})`);
      continue;
    }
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
  const prev = readPublished(dataDir, id);
  const d = diffLayer(prev, layer);
  for (const k of ["added", "removed", "changed"]) d[k].sort();
  const { file, bytes } = writeLayer(dataDir, layer);
  // Change history (data/changes/<id>.json), turned into RSS feeds by the site build.
  const history = recordChanges(dataDir, prev, layer, d, place);
  if (history) console.log(`  ${id}: change history ${history === "first" ? "started" : "updated"} (data/changes/${id}.json)`);
  console.log(
    `${d.flagged ? "⚠" : "✓"} ${id}: ${Object.keys(layer.counties).length} counties, ${bytes} bytes → data/${file}` +
      ` (+${d.added.length} −${d.removed.length} ~${d.changed.length}${d.flagged ? `, ${(d.fraction * 100).toFixed(0)}% changed — needs review` : ""})`
  );
  report.push({
    id,
    title: layer.title,
    file,
    asOf: { from: prev?.asOf ?? null, to: layer.asOf },
    flagged: d.flagged,
    fraction: Math.round(d.fraction * 1000) / 1000,
    totals: { counties: Object.keys(layer.counties).length, added: d.added.length, removed: d.removed.length, changed: d.changed.length },
    added: d.added.map((f) => ({ ...place(f), to: label(layer, layer.counties[f].code) })),
    removed: d.removed.map((f) => ({ ...place(f), from: label(prev, prev.counties[f].code) })),
    changed: d.changed.map((f) => ({
      ...place(f),
      from: `${label(prev, prev.counties[f].code)} (${prev.counties[f].confidence})`,
      to: `${label(layer, layer.counties[f].code)} (${layer.counties[f].confidence})`,
    })),
  });
}

writeFileSync(join(here, "last-run.json"), JSON.stringify(report, null, 2) + "\n");

if (review) {
  // One file per layer (so two refresh PRs never conflict), shown by the static review page
  // (sites/_template/admin.html) in the pull request's preview deploy and, after merge, as the
  // layer's latest refresh.
  mkdirSync(join(dataDir, "review"), { recursive: true });
  const generated = new Date().toISOString();
  for (const r of report) writeFileSync(join(dataDir, "review", `${r.id}.json`), JSON.stringify({ generated, ...r }, null, 2) + "\n");
  // Pull request text.
  const md = [];
  const flagged = report.some((r) => r.flagged);
  md.push(flagged ? "⚠ **Large change: please look closely before merging.**\n" : "");
  for (const r of report) {
    md.push(`### ${r.title} (\`${r.id}\`)`);
    md.push(`As of **${r.asOf.to}** (was ${r.asOf.from ?? "not published"}). ${r.totals.counties} counties: +${r.totals.added} added, −${r.totals.removed} removed, ${r.totals.changed} changed${r.flagged ? ` — **${(r.fraction * 100).toFixed(0)}% changed, flagged for review**` : ""}.`);
    const rows = [
      ...r.changed.map((c) => `| ${c.county}, ${c.st} | ${c.fips} | ${c.from} | ${c.to} |`),
      ...r.added.map((c) => `| ${c.county}, ${c.st} | ${c.fips} | — | ${c.to} |`),
      ...r.removed.map((c) => `| ${c.county}, ${c.st} | ${c.fips} | ${c.from} | — (No data) |`),
    ];
    if (rows.length) {
      md.push("\n| County | FIPS | Before | After |\n|---|---|---|---|");
      md.push(...rows.slice(0, 60));
      if (rows.length > 60) md.push(`\n…and ${rows.length - 60} more. See the review page in this PR's preview deploy (\`/admin.html\`).`);
    }
    md.push("");
  }
  writeFileSync(join(here, "last-run.md"), md.join("\n") + "\n");
}

process.exit(failed ? 1 : 0);
