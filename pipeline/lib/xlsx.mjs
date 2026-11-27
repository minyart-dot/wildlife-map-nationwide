// Minimal, dependency-free .xlsx reader: enough to pull the cell values out of one named sheet.
//
// An .xlsx file is a ZIP of XML parts. We read the ZIP central directory, inflate the entries we
// need (stored or deflate only), map the sheet name to its part via xl/workbook.xml and
// xl/_rels/workbook.xml.rels, and read cells using their references (e.g. "C5") so empty cells
// never shift columns. Values: shared strings (t="s"), inline strings (t="inlineStr"), plain
// strings (t="str", formula results), booleans (t="b") and numbers. Dates stay as serial numbers.
import { inflateRawSync } from "node:zlib";

/** Read the ZIP central directory. Returns Map<name, Buffer> of (uncompressed) entry contents. */
export function unzip(buf) {
  // End of central directory record: signature 0x06054b50, searched from the end (comment ≤ 64 KiB).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a ZIP file (no end-of-central-directory record)");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || p === 0xffffffff) throw new Error("ZIP64 archives are not supported");

  const out = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Corrupt ZIP central directory");
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`Corrupt ZIP local header for ${name}`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + compSize);
    if (method === 0) out.set(name, Buffer.from(data));
    else if (method === 8) out.set(name, inflateRawSync(data));
    else throw new Error(`ZIP entry ${name} uses unsupported compression method ${method}`);
  }
  return out;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (s) =>
  s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e]
  );

const attr = (tag, name) => {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag);
  return m ? unescapeXml(m[1]) : undefined;
};

/** Text of an <si> or <is> element: all <t> runs concatenated (rich text has several). */
const runText = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join("");

/** "C5" → 2 (zero-based column index). */
export function colIndex(ref) {
  const letters = /^[A-Z]+/.exec(ref)?.[0];
  if (!letters) throw new Error(`Bad cell reference: ${ref}`);
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const text = (files, name) => files.get(name)?.toString("utf8");

/** Sheet names in workbook order. */
export function sheetNames(buf) {
  const wb = text(unzip(buf), "xl/workbook.xml");
  if (!wb) throw new Error("Not an .xlsx workbook (xl/workbook.xml missing)");
  return [...wb.matchAll(/<sheet\s[^>]*\/?>/g)].map((m) => attr(m[0], "name"));
}

/**
 * Rows of one sheet as arrays of cell values (string | number | boolean | null).
 * Row and column positions follow the cell references; missing cells are null.
 * @param {Buffer} buf  the .xlsx file
 * @param {string} name sheet name, e.g. "Counties"
 */
export function readSheet(buf, name) {
  const files = unzip(buf);
  const wb = text(files, "xl/workbook.xml");
  if (!wb) throw new Error("Not an .xlsx workbook (xl/workbook.xml missing)");
  const sheetTag = [...wb.matchAll(/<sheet\s[^>]*\/?>/g)].map((m) => m[0]).find((t) => attr(t, "name") === name);
  if (!sheetTag) throw new Error(`Sheet "${name}" not found`);
  const rid = attr(sheetTag, "r:id");

  const rels = text(files, "xl/_rels/workbook.xml.rels") ?? "";
  const rel = [...rels.matchAll(/<Relationship\s[^>]*\/?>/g)].map((m) => m[0]).find((t) => attr(t, "Id") === rid);
  if (!rel) throw new Error(`Sheet "${name}": relationship ${rid} not found`);
  let target = attr(rel, "Target");
  target = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  target = target.replace(/[^/]+\/\.\.\//g, "");
  const xml = text(files, target);
  if (!xml) throw new Error(`Sheet "${name}": part ${target} missing`);

  const shared = [...(text(files, "xl/sharedStrings.xml") ?? "").matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => runText(m[1] ?? ""));

  const rows = [];
  let nextRow = 0;
  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = attr(rm[1], "r");
    const ri = r ? Number(r) - 1 : nextRow;
    nextRow = ri + 1;
    const row = [];
    let nextCol = 0;
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(cm[1], "r");
      const ci = ref ? colIndex(ref) : nextCol;
      nextCol = ci + 1;
      const t = attr(cm[1], "t");
      const body = cm[2] ?? "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let val = null;
      if (t === "inlineStr") val = runText(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? "");
      else if (v === undefined) val = null;
      else if (t === "s") val = shared[Number(v)] ?? null;
      else if (t === "str" || t === "e") val = unescapeXml(v);
      else if (t === "b") val = v === "1";
      else val = Number(v);
      while (row.length < ci) row.push(null);
      row[ci] = val;
    }
    while (rows.length < ri) rows.push([]);
    rows[ri] = row;
  }
  return rows;
}
