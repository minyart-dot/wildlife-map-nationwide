// Write a layer file with a content hash in its name (for year-long caching) and update the manifest.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function readManifest(dataDir) {
  const p = join(dataDir, "manifest.json");
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : { layers: {} };
}

export function readPublished(dataDir, id) {
  const entry = readManifest(dataDir).layers[id];
  if (!entry) return null;
  const p = join(dataDir, entry.file);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
}

/** Stable JSON: county keys sorted so diffs are minimal. */
function serialize(layer) {
  const counties = Object.fromEntries(Object.entries(layer.counties ?? {}).sort(([a], [b]) => a.localeCompare(b)));
  return JSON.stringify({ ...layer, counties });
}

export function writeLayer(dataDir, layer) {
  const body = serialize(layer);
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 8);
  const file = `${layer.id}.${hash}.json`;
  writeFileSync(join(dataDir, file), body + "\n");

  // Remove older versions of this layer.
  for (const f of readdirSync(dataDir)) {
    if (f !== file && f.startsWith(layer.id + ".") && /^[a-z0-9_]+\.[0-9a-f]{8}\.json$/.test(f)) unlinkSync(join(dataDir, f));
  }

  const manifest = readManifest(dataDir);
  manifest.layers[layer.id] = {
    file,
    title: layer.title,
    group: layer.group,
    asOf: layer.asOf,
    refresh: layer.refresh,
    counties: Object.keys(layer.counties ?? {}).length,
    points: (layer.points ?? []).length,
    bytes: Buffer.byteLength(body),
  };
  manifest.layers = Object.fromEntries(Object.entries(manifest.layers).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(join(dataDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return { file, bytes: Buffer.byteLength(body) };
}
