import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateRawSync, gzipSync } from "node:zlib";
import { readSheet, sheetNames, colIndex } from "../lib/xlsx.mjs";
import { saveRaw } from "../lib/raw.mjs";
import { COUNTIES } from "../lib/counties.mjs";
import build, { HEADER, band, countiesCsv, findWorkbook, noteFor, ordinal, padGeoid } from "../layers/wildfire.mjs";
import { validateLayer } from "../lib/validate.mjs";

// ---- tiny .xlsx builder (test helper) -------------------------------------------------------

/** Build ZIP bytes from { name: string | Buffer }. Entries ending in ".bin" are stored, others deflated. */
function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const store = name.endsWith(".bin");
    const comp = store ? data : deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(store ? 0 : 8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, comp);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const colName = (i) => {
  let s = "";
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};

/**
 * Minimal workbook. sheets: { name: rows[][] }. Strings go to sharedStrings (t="s"), except values
 * wrapped as { inline: "..." }; null cells are omitted (so references must carry the column).
 */
function xlsx(sheets) {
  const shared = [];
  const sid = (s) => (shared.includes(s) ? shared.indexOf(s) : shared.push(s) - 1);
  const names = Object.keys(sheets);
  const files = {
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    "xl/workbook.xml":
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
      // Deliberately list rIds out of order vs sheet files to prove we follow the rels.
      names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${names.length - i}"/>`).join("") +
      `</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels":
      `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      names.map((_, i) => `<Relationship Id="rId${names.length - i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
      `<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
  };
  names.forEach((n, i) => {
    const rows = sheets[n]
      .map((row, r) => {
        const cells = row
          .map((v, c) => {
            const ref = `${colName(c)}${r + 1}`;
            if (v === null || v === undefined) return "";
            if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
            if (typeof v === "object") return `<c r="${ref}" t="inlineStr"><is><t>${esc(v.inline)}</t></is></c>`;
            return `<c r="${ref}" t="s"><v>${sid(v)}</v></c>`;
          })
          .join("");
        return `<row r="${r + 1}">${cells}</row>`;
      })
      .join("");
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  });
  files["xl/sharedStrings.xml"] =
    `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}">` +
    shared.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join("") +
    `</sst>`;
  files["docProps/thumbnail.bin"] = Buffer.from([1, 2, 3]); // a stored (uncompressed) entry
  return zip(files);
}

// ---- xlsx reader -----------------------------------------------------------------------------

test("xlsx: reads a named sheet with shared + inline strings, numbers and gaps", () => {
  const buf = xlsx({
    "Data Download": [["Wildfire Risk to Communities"]],
    Counties: [
      ["GEOID", "NAME", "VALUE"],
      ["1001", "Autauga County, AL", 0.481],
      ["1003", null, { inline: "R&D <x>" }],
      [],
      [null, null, 7],
    ],
  });
  assert.deepEqual(sheetNames(buf), ["Data Download", "Counties"]);
  assert.deepEqual(readSheet(buf, "Data Download"), [["Wildfire Risk to Communities"]]);
  const rows = readSheet(buf, "Counties");
  assert.deepEqual(rows[1], ["1001", "Autauga County, AL", 0.481]);
  assert.deepEqual(rows[2], ["1003", null, "R&D <x>"]); // the empty B3 does not shift C3
  assert.deepEqual(rows[3], []);
  assert.deepEqual(rows[4], [null, null, 7]);
  assert.throws(() => readSheet(buf, "Nope"), /not found/);
  assert.throws(() => readSheet(Buffer.from("not a zip at all, sorry"), "Counties"), /ZIP/);
});

test("xlsx: column references", () => {
  assert.equal(colIndex("A1"), 0);
  assert.equal(colIndex("P2"), 15);
  assert.equal(colIndex("Z9"), 25);
  assert.equal(colIndex("AA10"), 26);
  assert.equal(colIndex("AZ3"), 51);
});

// ---- wildfire helpers ------------------------------------------------------------------------

test("GEOID padding", () => {
  assert.equal(padGeoid("1001", "0500000US01001"), "01001");
  assert.equal(padGeoid("48029"), "48029");
  assert.equal(padGeoid(1003), "01003");
  assert.equal(padGeoid("", "0500000US02013"), "02013");
  assert.throws(() => padGeoid("1001", "0500000US01003"), /disagree/);
  assert.throws(() => padGeoid("", ""), /Bad county GEOID/);
});

test("percentile bands", () => {
  assert.equal(band(1), "p90");
  assert.equal(band(0.9), "p90");
  assert.equal(band(0.899), "p70");
  assert.equal(band("0.7"), "p70");
  assert.equal(band(0.481), "p40");
  assert.equal(band(0.4), "p40");
  assert.equal(band(0.399), "p0");
  assert.equal(band(0), "p0");
  assert.equal(band(""), null);
  assert.equal(band(null), null);
  assert.equal(band("n/a"), null);
  assert.equal(band(1.5), null);
});

test("note text and ordinals", () => {
  assert.deepEqual([0.01, 0.02, 0.03, 0.04, 0.11, 0.12, 0.13, 0.21, 0.818, 1].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "82nd", "100th"]);
  const r = { RISK_NATIONAL_RANK: "0.818", RISK_STATE_RANK: "0.939", BP_NATIONAL_RANK: "0.841", BUILDINGS_FRACTION_DE: "0.656758105" };
  assert.equal(noteFor(r), "Risk to homes: 82nd pct nationally, 94th in state · Likelihood: 84th pct · Buildings directly exposed: 66%");
});

test("finds the newest workbook link on the download page", () => {
  const html = `<a href="https://wildfirerisk.org/wp-content/uploads/2024/05/wrc_download_20240501.xlsx">old</a>
    <a class="btn" href='/wp-content/uploads/2026/04/wrc_download_20260415.xlsx'>Download</a>`;
  assert.deepEqual(findWorkbook(html), {
    url: "https://wildfirerisk.org/wp-content/uploads/2026/04/wrc_download_20260415.xlsx",
    date: "2026-04-15",
  });
  assert.throws(() => findWorkbook("<p>nothing</p>"), /page changed/);
});

// ---- end to end: workbook → CSV snapshot → layer ---------------------------------------------

const tmp = mkdtempSync(join(tmpdir(), "wildfire-raw-"));
after(() => {
  delete process.env.PIPELINE_RAW_ROOT;
  rmSync(tmp, { recursive: true, force: true });
});

// The two rows quoted from the real workbook (2026-04-15 release).
const REAL = {
  "01001": ["1001", "0500000US01001", "AL", "Autauga County, AL", "Alabama", 1, 1, 161526, 30450, 0.082660099, 0.232807882, 0.68453202, 0.333, 0.505, 0.348, 0.481],
  "01003": ["1003", "0500000US01003", "AL", "Baldwin County, AL", "Alabama", 1, 3, 161527, 120300, 0.070656692, 0.272585204, 0.656758105, 0.924, 0.841, 0.939, 0.818],
};

/**
 * Fake rows for every reference county (CT as its 8 pre-2022 counties). Ranks are independent
 * pseudo-random numbers: a pessimistic case for file size (real ranks correlate and compress better).
 */
function fakeRows({ oldCt = true } = {}) {
  let seed = 1;
  const rnd = () => Math.round(((seed = (seed * 48271) % 2147483647) / 2147483647) * 1000) / 1000;
  const list = COUNTIES.filter((c) => !(oldCt && c.st === "CT"));
  if (oldCt) for (const f of ["09001", "09003", "09005", "09007", "09009", "09011", "09013", "09015"]) list.push({ fips: f, full: "Old County", st: "CT", state: "Connecticut" });
  const rows = [HEADER];
  list.forEach((c, i) => {
    if (REAL[c.fips]) return rows.push(REAL[c.fips]);
    const de = rnd();
    rows.push([
      String(Number(c.fips)), `0500000US${c.fips}`, c.st, `${c.full}, ${c.st}`, c.state,
      Number(c.fips.slice(0, 2)), Number(c.fips.slice(2)), 161526 + i, 1000 + i,
      (1 - de) / 2, (1 - de) / 2, de, rnd(), rnd(), rnd(), rnd(),
    ]);
  });
  return rows;
}

test("end to end: Counties sheet → CSV snapshot → valid layer", () => {
  process.env.PIPELINE_RAW_ROOT = tmp;
  const book = xlsx({ "Data Download": [["Wildfire Risk to Communities"]], METADATA: [["x"]], States: [["GEOID"]], Counties: fakeRows() });
  const csv = countiesCsv(readSheet(book, "Counties"));
  assert.match(csv.split("\n")[1], /^1001,0500000US01001,AL,"Autauga County, AL",Alabama,1,1,/);
  saveRaw("wildfire", Buffer.from(csv), { ext: "csv", url: "https://wildfirerisk.org/wp-content/uploads/2026/04/wrc_download_20260415.xlsx", date: "2026-04-15", meta: { sourceFile: "wrc_download_20260415.xlsx", sourceSha256: "0".repeat(64), sourceDate: "2026-04-15", retrieved: "2026-11-27" } });

  const layer = build();
  assert.deepEqual(validateLayer(layer), []);
  assert.equal(layer.asOf, "2026-04-15");
  assert.equal(layer.refresh, "annual");
  assert.equal(layer.counties["09001"], undefined); // old CT county skipped
  assert.match(layer.coverageNote, /Connecticut/);
  const n = Object.keys(layer.counties).length;
  assert.equal(n, COUNTIES.filter((c) => c.st !== "CT").length);
  assert.deepEqual(layer.counties["01001"], {
    code: "p40",
    note: "Risk to homes: 48th pct nationally, 35th in state · Likelihood: 51st pct · Buildings directly exposed: 68%",
    confidence: "official",
    source: "usfs-wrc",
    updated: "2026-04-15",
  });
  assert.equal(layer.counties["01003"].code, "p70");
  assert.equal(layer.counties["01003"].note, "Risk to homes: 82nd pct nationally, 94th in state · Likelihood: 84th pct · Buildings directly exposed: 66%");
  // Stays small. Random ranks are the worst case (~38 KB gzipped); real ranks compress better.
  const gz = gzipSync(JSON.stringify(layer), { level: 9 }).length;
  assert.ok(gz < 40_000, `layer is ${gz} bytes gzipped`);

  // Refuses an unknown FIPS, and a short table.
  const bad = fakeRows();
  bad.push(["99999", "0500000US99999", "ZZ", "Nowhere", "Nowhere", 99, 999, 1, 1, 0, 0, 0, 0.5, 0.5, 0.5, 0.5]);
  saveRaw("wildfire", Buffer.from(countiesCsv(bad)), { ext: "csv", url: "https://x.test/a.xlsx", date: "2026-04-16" });
  assert.throws(() => build(), /99999/);
  saveRaw("wildfire", Buffer.from(countiesCsv(fakeRows().slice(0, 3000))), { ext: "csv", url: "https://x.test/b.xlsx", date: "2026-04-17" });
  assert.throws(() => build(), /refusing to publish/);
});

test("refuses a changed Counties header", () => {
  assert.throws(() => countiesCsv([["GEOID", "NAME"], ["1001", "x"]]), /header changed/);
});
