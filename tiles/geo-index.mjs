// Build the static "find a place" index files from Census data (runs in tiles/build.sh).
//
// Usage: node tiles/geo-index.mjs <work dir> <out dir>
//   reads  <work>/counties.geojson, <work>/states.geojson   (from mapshaper, 50 states + DC)
//          <work>/gaz_place.txt, <work>/gaz_zcta.txt         (Census Gazetteer, tab-delimited)
//   writes <out>/counties-index.json  states + counties with bounding boxes (for dropdowns / zoom)
//          <out>/places.json          towns and cities: name, state, point, county FIPS
//          <out>/zips.json            ZIP Code Tabulation Areas: zip, point, county FIPS
//
// Each place/ZIP point is assigned to the county polygon that contains it (point-in-polygon),
// so search results can say "San Antonio · Bexar County, TX" without any live geocoder.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [work, out] = process.argv.slice(2);
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

// ---------- polygons ----------
function ringsOf(geom) {
  if (!geom) return [];
  if (geom.type === "Polygon") return [geom.coordinates];
  if (geom.type === "MultiPolygon") return geom.coordinates;
  return [];
}

/** Bounding box; handles the Aleutians crossing 180° by shifting east longitudes negative. */
function bboxOf(polys) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const pts = polys.flatMap((p) => p[0]);
  const crosses = pts.some(([x]) => x > 90) && pts.some(([x]) => x < -90);
  for (const [x0, y] of pts) {
    const x = crosses && x0 > 0 ? x0 - 360 : x0;
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [round(w, 3), round(s, 3), round(e, 3), round(n, 3)];
}

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inPolys(x, y, polys) {
  for (const p of polys) {
    if (!inRing(x, y, p[0])) continue;
    let hole = false;
    for (let h = 1; h < p.length; h++) if (inRing(x, y, p[h])) { hole = true; break; }
    if (!hole) return true;
  }
  return false;
}

const counties = JSON.parse(readFileSync(join(work, "counties.geojson"), "utf8")).features.map((f) => {
  const polys = ringsOf(f.geometry);
  // Raw (unshifted) bbox for point tests.
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of polys) for (const [x, y] of p[0]) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  return { ...f.properties, polys, raw: [w, s, e, n], bbox: bboxOf(polys) };
});
const states = JSON.parse(readFileSync(join(work, "states.geojson"), "utf8")).features.map((f) => ({
  ...f.properties,
  bbox: bboxOf(ringsOf(f.geometry)),
}));

// Grid index (1° cells) so each point checks only a few counties.
const grid = new Map();
const cell = (x, y) => `${Math.floor(x)},${Math.floor(y)}`;
for (const c of counties) {
  const [w, s, e, n] = c.raw;
  for (let x = Math.floor(w); x <= Math.floor(e); x++)
    for (let y = Math.floor(s); y <= Math.floor(n); y++) {
      const k = `${x},${y}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(c);
    }
}
function countyAt(lon, lat) {
  for (const c of grid.get(cell(lon, lat)) ?? []) {
    const [w, s, e, n] = c.raw;
    if (lon < w || lon > e || lat < s || lat > n) continue;
    if (inPolys(lon, lat, c.polys)) return c.fips;
  }
  return null;
}

// ---------- Gazetteer ----------
function readTsv(path) {
  const buf = readFileSync(path);
  let text = buf.toString("utf8");
  if (text.includes("�")) text = buf.toString("latin1"); // older Gazetteer files are Latin-1
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const head = lines[0].split("\t").map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const cols = l.split("\t");
    return Object.fromEntries(head.map((h, i) => [h, (cols[i] ?? "").trim()]));
  });
}

const STATES = new Set(states.map((s) => s.st));

// "San Antonio city" -> "San Antonio"; "Nashville-Davidson metropolitan government (balance)" -> "Nashville-Davidson"
const SUFFIX = /\s+(city and borough|consolidated government \(balance\)|metropolitan government \(balance\)|unified government \(balance\)|metro government \(balance\)|urban county|corporation|municipality|borough|village|town|city|CDP|\(balance\))$/i;
function cleanPlaceName(name) {
  let s = name;
  for (let i = 0; i < 2 && SUFFIX.test(s); i++) s = s.replace(SUFFIX, "");
  return s.trim() || name;
}

let unassigned = 0;
const places = [];
for (const r of readTsv(join(work, "gaz_place.txt"))) {
  if (!STATES.has(r.USPS)) continue; // drop territories
  const lat = Number(r.INTPTLAT), lon = Number(r.INTPTLONG);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const fips = countyAt(lon, lat);
  if (!fips) unassigned++;
  // kind 0 = incorporated place (city/town/village), 1 = census-designated place (unincorporated)
  // Land area (sq mi) is the tiebreaker for same-named towns: the Gazetteer has no population,
  // and area is a fair proxy (San Antonio, TX before San Antonio, FL).
  const area = Math.round(Number(r.ALAND_SQMI) || 0);
  places.push([cleanPlaceName(r.NAME), r.USPS, round(lat, 4), round(lon, 4), fips, r.LSAD === "57" || / CDP$/.test(r.NAME) ? 1 : 0, area]);
}

const zips = [];
for (const r of readTsv(join(work, "gaz_zcta.txt"))) {
  const zip = r.GEOID;
  if (!/^\d{5}$/.test(zip)) continue;
  if (/^00[6-9]/.test(zip) || /^969/.test(zip)) continue; // PR/VI, Guam/MP: outside v1 coverage
  const lat = Number(r.INTPTLAT), lon = Number(r.INTPTLONG);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const fips = countyAt(lon, lat);
  if (!fips) unassigned++;
  zips.push([zip, round(lat, 4), round(lon, 4), fips]);
}

writeFileSync(
  join(out, "counties-index.json"),
  JSON.stringify({
    states: states.sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.st, s.name, s.fips, ...s.bbox]),
    counties: counties.sort((a, b) => a.fips.localeCompare(b.fips)).map((c) => [c.fips, c.name, c.full, c.st, ...c.bbox]),
  })
);
writeFileSync(join(out, "places.json"), JSON.stringify({ places }));
writeFileSync(join(out, "zips.json"), JSON.stringify({ zips }));
console.log(`Index: ${states.length} states, ${counties.length} counties, ${places.length} places, ${zips.length} ZIPs (${unassigned} points outside any county polygon)`);
if (!process.env.GEO_SKIP_COUNT_CHECK && (places.length < 25000 || zips.length < 30000)) {
  console.error("Unexpectedly few places or ZIPs; check the Gazetteer download.");
  process.exit(1);
}
