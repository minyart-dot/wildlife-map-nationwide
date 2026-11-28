// Change history per layer: data/changes/<id>.json (array, newest first). run.mjs appends an entry
// when a build actually changes the published layer (counties added/removed/changed, or a new
// asOf). The site build turns these into static RSS feeds (scripts/lib/feeds.mjs); they are not
// shipped to visitors as JSON.
//
// Deterministic: an entry depends only on the previous and new layer files, never on "today", so
// re-running the pipeline without new source data changes nothing.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MAX_ENTRIES = 50;
export const MAX_ITEMS = 300;

const label = (layer, code) => layer?.categories.find((c) => c.code === code)?.label ?? code;

/**
 * Before/after labels for one county, using the layer's category labels. Confidence is added only
 * when the label stays the same (a confidence-only change would otherwise read "X → X").
 */
function fromTo(prev, next, f) {
  const a = prev?.counties?.[f];
  const b = next.counties?.[f];
  let from = a ? label(prev, a.code) : "No data";
  let to = b ? label(next, b.code) : "No data";
  if (a && b && from === to) {
    from = `${from} (${a.confidence})`;
    to = `${to} (${b.confidence})`;
  }
  return { from, to };
}

/**
 * Entry for one build, or null when nothing changed (no county differences and the same asOf).
 * @param {any} prev  published layer (or null)
 * @param {any} next  new layer
 * @param {{added:string[], removed:string[], changed:string[]}} d  diffLayer() result
 * @param {(fips:string)=>{fips:string,county:string,st:string}} place
 */
export function changeEntry(prev, next, d, place) {
  const n = d.added.length + d.removed.length + d.changed.length;
  if (n === 0 && prev?.asOf === next.asOf) return null;
  const fips = [...d.changed, ...d.added, ...d.removed].sort();
  const all = fips.map((f) => ({ ...place(f), ...fromTo(prev, next, f) }));
  const entry = {
    asOf: next.asOf,
    title: next.title,
    totals: { added: d.added.length, removed: d.removed.length, changed: d.changed.length, counties: Object.keys(next.counties ?? {}).length },
    items: all.slice(0, MAX_ITEMS),
  };
  if (all.length > MAX_ITEMS) entry.truncated = all.length - MAX_ITEMS;
  return entry;
}

/** First entry for a layer that has no history yet ("Layer published"). */
export function firstEntry(layer) {
  return {
    asOf: layer.asOf,
    title: layer.title,
    first: true,
    totals: { added: 0, removed: 0, changed: 0, counties: Object.keys(layer.counties ?? {}).length },
  };
}

/**
 * New history with `entry` at the front; an entry with the same asOf is replaced, not duplicated
 * (a replaced "Layer published" entry keeps its `first` flag).
 */
export function addEntry(list, entry) {
  const old = (list ?? []).find((e) => e.asOf === entry.asOf);
  if (old?.first && !entry.first) entry = { asOf: entry.asOf, title: entry.title, first: true, ...entry };
  const rest = (list ?? []).filter((e) => e.asOf !== entry.asOf);
  return [entry, ...rest].sort((a, b) => b.asOf.localeCompare(a.asOf)).slice(0, MAX_ENTRIES);
}

export function readChanges(dataDir, id) {
  const p = join(dataDir, "changes", `${id}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
}

export function writeChanges(dataDir, id, list) {
  mkdirSync(join(dataDir, "changes"), { recursive: true });
  writeFileSync(join(dataDir, "changes", `${id}.json`), JSON.stringify(list, null, 2) + "\n");
}

/**
 * Update data/changes/<id>.json after a build. Returns "first" | "added" | null (unchanged).
 */
export function recordChanges(dataDir, prev, next, d, place) {
  const list = readChanges(dataDir, next.id);
  if (!list) {
    writeChanges(dataDir, next.id, [firstEntry(next)]);
    return "first";
  }
  const entry = changeEntry(prev, next, d, place);
  if (!entry) return null;
  writeChanges(dataDir, next.id, addEntry(list, entry));
  return "added";
}
