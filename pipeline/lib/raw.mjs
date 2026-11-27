// Raw source snapshots. Every automated layer downloads its source into
//   pipeline/raw/<id>/<YYYY-MM-DD>.<ext>.gz   (+ index.json listing url, date, sha256)
// and builds ONLY from the latest committed snapshot, so `npm run pipeline` is reproducible and
// every published number can be traced back to the exact file it came from.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const RAW_ROOT = join(here, "..", "raw");
// Tests point this at a temp folder with PIPELINE_RAW_ROOT; unset (always, outside tests) = RAW_ROOT.
const rawRoot = () => process.env.PIPELINE_RAW_ROOT || RAW_ROOT;

const UA = "wildlife-map-pipeline/1.0 (open data project; https://github.com/minyart-dot/wildlife-map-nationwide)";

/** Today's date in UTC (YYYY-MM-DD). Fetching is the only place "today" is used. */
export const today = () => new Date().toISOString().slice(0, 10);

/** GET with retries. Returns a Buffer. Throws with the HTTP status on failure. */
export async function download(url, { accept, tries = 4 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, ...(accept ? { Accept: accept } : {}) }, redirect: "follow" });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  throw last;
}

function readIndex(id) {
  const p = join(rawRoot(), id, "index.json");
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : { snapshots: [] };
}

/**
 * Save a snapshot unless it is byte-identical to the latest one.
 * @returns {{ changed: boolean, file: string }}
 */
export function saveRaw(id, buf, { ext, url, date = today(), keep = 60, meta = {} }) {
  const dir = join(rawRoot(), id);
  mkdirSync(dir, { recursive: true });
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const index = readIndex(id);
  const latest = index.snapshots[0];
  if (latest && latest.sha256 === sha256) return { changed: false, file: latest.file };

  const file = `${date}.${ext}.gz`;
  writeFileSync(join(dir, file), gzipSync(buf, { level: 9, mtime: 0 }));
  index.snapshots = [{ file, date, url, sha256, bytes: buf.length, ...meta }, ...index.snapshots.filter((s) => s.file !== file)];
  // Keep the newest `keep` snapshots in the repo; older ones stay in git history.
  for (const old of index.snapshots.slice(keep)) {
    const p = join(dir, old.file);
    if (existsSync(p)) unlinkSync(p);
  }
  index.snapshots = index.snapshots.slice(0, keep);
  writeFileSync(join(dir, "index.json"), JSON.stringify(index, null, 2) + "\n");
  return { changed: true, file };
}

export class NoSnapshotError extends Error {}

/** Latest snapshot: { file, date, url, sha256, text, buf, ...meta }. Throws NoSnapshotError if none. */
export function latestRaw(id) {
  const s = readIndex(id).snapshots[0];
  if (!s) throw new NoSnapshotError(`No raw snapshot for ${id} yet. Run: node pipeline/fetch.mjs ${id}`);
  const buf = gunzipSync(readFileSync(join(rawRoot(), id, s.file)));
  return { ...s, buf, text: buf.toString("utf8") };
}

/** Parse simple CSV (quoted fields allowed). Returns array of objects keyed by trimmed header. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const head = (rows.shift() ?? []).map((h) => h.trim().replace(/^﻿/, ""));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}
