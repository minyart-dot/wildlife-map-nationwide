import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { COUNTIES } from "../lib/counties.mjs";
import { validateLayer } from "../lib/validate.mjs";

// raw.mjs reads PIPELINE_RAW_ROOT at import time, so set it before importing raw.mjs or the layer
// (dynamic imports only: static imports are hoisted above this assignment).
const tmp = mkdtempSync(join(tmpdir(), "endangered-raw-"));
process.env.PIPELINE_RAW_ROOT = tmp;
const { fetchAllRows, fetchSource, toRecords, toCsv, binFor, countSpecies, noteFor, buildFrom, exportUrl } = await import("../layers/endangered.mjs");
const { latestRaw, parseCsv, RAW_ROOT } = await import("../lib/raw.mjs");
assert.equal(RAW_ROOT, tmp);
test.after(() => rmSync(tmp, { recursive: true, force: true }));

const COLUMNS = [
  { tablePath: "/species", displayName: "Common Name", id: "cn" },
  { tablePath: "/species", displayName: "Scientific Name", id: "sn" },
  { tablePath: "/species", displayName: "ESA Listing Status", id: "status" },
  { tablePath: "/species", displayName: "Listing Date", id: "listing_date" },
  { tablePath: "/species/current_range_county", displayName: "County FIPS", id: "fips" },
];
const row = (cn, sn, id, status, fips) => [cn, { value: sn, url: `https://ecos.fws.gov/ecp/species/${id}` }, status, "06-14-1976", fips];

/** Fake ECOS export: serves `all` rows with limit/offset paging. Records each requested URL. */
function fakeEcos(all, { ignoreOffset = false, cap = Infinity, totalCount = all.length } = {}) {
  const calls = [];
  const download = async (url) => {
    calls.push(url);
    const p = new URL(url).searchParams;
    const limit = Math.min(Number(p.get("limit")), cap);
    const offset = ignoreOffset ? 0 : Number(p.get("offset") ?? 0);
    return Buffer.from(JSON.stringify({ meta: { filters: [], sorts: [], columns: COLUMNS, totalCount, isLimitRestrictedByLicense: false }, data: all.slice(offset, offset + limit) }));
  };
  return { download, calls };
}
const noSleep = async () => {};

/** A plausible nationwide export: species in the first `n` reference counties, plus edge cases. */
function nationwide(n = 1200) {
  const rows = [];
  COUNTIES.slice(0, n).forEach((c, i) => {
    const k = (i % 7) + 1; // 1..7 species
    for (let j = 0; j < k; j++) rows.push(row(`Species ${j}`, `Genus species${j}`, 1000 + j, j % 3 === 0 ? "Threatened" : "Endangered", c.fips));
  });
  rows.push(row("Lost fips", "Nullus nullus", 9, "Endangered", null));
  rows.push(row("Blank fips", "Nullus blankus", 10, "Endangered", ""));
  rows.push(row("Coqui", "Eleutherodactylus sp.", 11, "Endangered", "72001")); // Puerto Rico: not on the map
  return rows;
}

test("export URL is encoded with URLSearchParams", () => {
  const u = new URL(exportUrl({ limit: 10, offset: 20 }));
  assert.equal(u.searchParams.get("columns"), "/species@cn,sn,status,listing_date;/species/current_range_county@fips");
  assert.equal(u.searchParams.get("filter"), "/species@status in ('Endangered','Threatened')");
  assert.equal(u.searchParams.get("format"), "json");
  assert.equal(u.searchParams.get("offset"), "20");
});

test("pages with limit/offset until totalCount is reached", async () => {
  const all = nationwide(30);
  const { download, calls } = fakeEcos(all);
  const r = await fetchAllRows({ download, pageSize: 25, sleep: noSleep });
  assert.equal(r.rows.length, all.length);
  assert.equal(calls.length, Math.ceil(all.length / 25));
  assert.deepEqual(calls.map((u) => new URL(u).searchParams.get("offset")), calls.map((_, i) => String(i * 25)));
});

test("copes with a server that returns fewer rows than asked", async () => {
  const all = nationwide(30);
  const r = await fetchAllRows({ ...fakeEcos(all, { cap: 10 }), pageSize: 25, sleep: noSleep });
  assert.equal(r.rows.length, all.length);
});

test("throws if the offset parameter is ignored", async () => {
  await assert.rejects(fetchAllRows({ ...fakeEcos(nationwide(30), { ignoreOffset: true }), pageSize: 25, sleep: noSleep }), /offset/);
});

test("throws if rows run out before totalCount", async () => {
  const all = nationwide(30);
  await assert.rejects(fetchAllRows({ ...fakeEcos(all, { totalCount: all.length + 5 }), pageSize: 25, sleep: noSleep }), /incomplete/);
});

test("throws on a non-JSON answer", async () => {
  await assert.rejects(fetchAllRows({ download: async () => Buffer.from("<html>Maintenance</html>"), sleep: noSleep }), /did not return JSON/);
});

test("records: null/blank fips dropped, fips padded, sn object unpacked", () => {
  const { records, droppedNoFips } = toRecords(COLUMNS, [
    row("Watercress darter", "Etheostoma nuchale", 5, "Endangered", "1073"),
    row("X", "Y z", 6, "Threatened", null),
    [null, { value: "Only scientific", url: null }, "Threatened", null, "48029"],
  ]);
  assert.equal(droppedNoFips, 1);
  assert.deepEqual(records[0], { fips: "01073", status: "Endangered", common_name: "Watercress darter", scientific_name: "Etheostoma nuchale", species_url: "https://ecos.fws.gov/ecp/species/5" });
  assert.equal(records[1].common_name, "");
  assert.equal(records[1].species_url, "");
});

test("CSV is sorted, de-duplicated and round-trips through parseCsv", () => {
  const recs = [
    { fips: "48029", status: "Endangered", common_name: "Golden-cheeked warbler", scientific_name: "Setophaga chrysoparia", species_url: "u1" },
    { fips: "01073", status: "Threatened", common_name: 'Odd, "quoted" name', scientific_name: "A b", species_url: "u2" },
    { fips: "48029", status: "Endangered", common_name: "Bracted twistflower", scientific_name: "Streptanthus bracteatus", species_url: "u3" },
    { fips: "48029", status: "Endangered", common_name: "Golden-cheeked warbler", scientific_name: "Setophaga chrysoparia", species_url: "u1" },
  ];
  const csv = toCsv(recs);
  assert.equal(csv, toCsv(recs.slice().reverse()), "order-independent");
  const back = parseCsv(csv);
  assert.equal(back.length, 3);
  assert.deepEqual(back.map((r) => r.fips + " " + r.common_name), ["01073 " + 'Odd, "quoted" name', "48029 Bracted twistflower", "48029 Golden-cheeked warbler"]);
});

test("bins", () => {
  assert.deepEqual([0, 1, 2, 3, 5, 6, 10, 11, 20, 21, 300].map(binFor), ["0", "1-2", "1-2", "3-5", "3-5", "6-10", "6-10", "11-20", "11-20", "21+", "21+"]);
});

test("counts distinct species; E and T separately; E wins for a species listed both ways", () => {
  const rows = [
    { fips: "48029", status: "Endangered", common_name: "Golden-cheeked warbler", scientific_name: "S c", species_url: "u1" },
    { fips: "48029", status: "Threatened", common_name: "Golden-cheeked warbler", scientific_name: "S c", species_url: "u1" },
    { fips: "48029", status: "Threatened", common_name: "Texas wild-rice", scientific_name: "Z t", species_url: "u2" },
    { fips: "48029", status: "Endangered", common_name: "Texas blind salamander", scientific_name: "E r", species_url: "u3" },
    { fips: "48029", status: "Endangered", common_name: "Whooping crane", scientific_name: "G a", species_url: "u4" },
    { fips: "72001", status: "Endangered", common_name: "Coqui", scientific_name: "E sp", species_url: "u5" },
    { fips: "09001", status: "Endangered", common_name: "Old CT", scientific_name: "C t", species_url: "u6" },
    { fips: "46113", status: "Endangered", common_name: "Renamed", scientific_name: "R n", species_url: "u7" },
  ];
  const { byCounty, territories, ctOld } = countSpecies(rows);
  assert.equal(byCounty.get("48029").size, 4);
  assert.equal(territories, 1);
  assert.deepEqual(ctOld, ["09001"]);
  assert.equal(byCounty.get("46102").size, 1);
  assert.equal(noteFor(byCounty.get("48029")), "4 listed: 3 endangered, 1 threatened — e.g. Golden-cheeked warbler, Texas blind salamander, Texas wild-rice, …");
  assert.throws(() => countSpecies([{ ...rows[0], fips: "99999" }]), /not in the Census reference/);
});

test("fetchSource → snapshot → build: full layer, valid, zeros only where ECOS has none", async () => {
  const all = nationwide(1200);
  const r = await fetchSource({ download: fakeEcos(all).download, sleep: noSleep });
  assert.equal(r.changed, true);
  const raw = latestRaw("endangered");
  assert.equal(raw.totalCount, all.length);
  assert.equal(raw.rowsReceived, all.length);
  assert.equal(raw.droppedNoFips, 2);
  const layer = buildFrom(raw);
  assert.deepEqual(validateLayer(layer), []);
  assert.equal(Object.keys(layer.counties).length, COUNTIES.length);
  const first = COUNTIES[0].fips, last = COUNTIES.at(-1).fips;
  assert.equal(layer.counties[first].code, "1-2");
  assert.match(layer.counties[first].note, /^1 listed: 1 threatened — Species 0$/);
  assert.equal(layer.counties[last].code, "0");
  assert.equal(layer.counties[last].confidence, "official");
  assert.equal(layer.asOf, raw.retrieved);
  // Same data again: no new snapshot.
  assert.equal((await fetchSource({ download: fakeEcos(all).download, sleep: noSleep })).changed, false);
});

test("completeness guard: too few counties or a short snapshot throws", () => {
  const csv = toCsv(toRecords(COLUMNS, nationwide(200)).records);
  const n = csv.trim().split("\n").length - 1;
  const base = { file: "x.csv.gz", date: "2026-11-27", retrieved: "2026-11-27", text: csv, totalCount: n + 3, rowsReceived: n + 3, rowsKept: n };
  assert.throws(() => buildFrom(base), /only 200 counties/);
  const full = toCsv(toRecords(COLUMNS, nationwide(1200)).records);
  const m = full.trim().split("\n").length - 1;
  assert.throws(() => buildFrom({ ...base, text: full, rowsKept: m, rowsReceived: 10 }), /incomplete/);
  assert.throws(() => buildFrom({ ...base, text: full, rowsKept: m + 1 }), /index.json says/);
});

test("old Connecticut counties: CT shows No data, with a coverage note", () => {
  const recs = toRecords(COLUMNS, [...nationwide(1200), row("CT bird", "C b", 77, "Endangered", "9001")]).records;
  const text = toCsv(recs);
  const n = text.trim().split("\n").length - 1;
  const layer = buildFrom({ file: "x", date: "2026-11-27", retrieved: "2026-11-27", text, totalCount: 1, rowsReceived: 1, rowsKept: n });
  assert.ok(!COUNTIES.filter((c) => c.st === "CT").some((c) => layer.counties[c.fips]));
  assert.match(layer.coverageNote, /Connecticut/);
});

test("gzipped layer stays small", () => {
  const recs = toRecords(COLUMNS, nationwide(3000)).records;
  const text = toCsv(recs);
  const n = text.trim().split("\n").length - 1;
  const layer = buildFrom({ file: "x", date: "2026-11-27", retrieved: "2026-11-27", text, totalCount: 1, rowsReceived: 1, rowsKept: n });
  assert.ok(gzipSync(JSON.stringify(layer)).length < 40_000);
});
