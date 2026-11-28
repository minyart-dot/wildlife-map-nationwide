import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addEntry, changeEntry, MAX_ENTRIES, MAX_ITEMS, readChanges, recordChanges } from "../lib/changes.mjs";
import { diffLayer } from "../lib/validate.mjs";

const cats = [
  { code: "no", label: "Not on list", color: "neutral" },
  { code: "yes", label: "Infested zone", color: "#c00" },
];
const rec = (code, confidence = "official") => ({ code, confidence, source: "s", updated: "2026-01-01" });
const layer = (asOf, counties) => ({ id: "x", title: "Test layer", asOf, categories: cats, counties });
const place = (fips) => ({ fips, county: `C${fips}`, st: "TX" });

test("no entry when nothing changed; entry when asOf alone changes", () => {
  const a = layer("2026-01-01", { 48001: rec("no") });
  assert.equal(changeEntry(a, a, diffLayer(a, a), place), null);
  const b = layer("2026-01-08", { 48001: rec("no") });
  const e = changeEntry(a, b, diffLayer(a, b), place);
  assert.deepEqual(e, { asOf: "2026-01-08", title: "Test layer", totals: { added: 0, removed: 0, changed: 0, counties: 1 }, items: [] });
});

test("items use category labels, No data for added/removed, confidence only when the label stays", () => {
  const a = layer("2026-01-01", { 48001: rec("no"), 48003: rec("yes"), 48005: rec("yes", "regional") });
  const b = layer("2026-01-08", { 48001: rec("yes"), 48005: rec("yes"), 48007: rec("no") });
  const e = changeEntry(a, b, diffLayer(a, b), place);
  assert.deepEqual(e.totals, { added: 1, removed: 1, changed: 2, counties: 3 });
  assert.deepEqual(e.items, [
    { fips: "48001", county: "C48001", st: "TX", from: "Not on list", to: "Infested zone" },
    { fips: "48003", county: "C48003", st: "TX", from: "Infested zone", to: "No data" },
    { fips: "48005", county: "C48005", st: "TX", from: "Infested zone (regional)", to: "Infested zone (official)" },
    { fips: "48007", county: "C48007", st: "TX", from: "No data", to: "Not on list" },
  ]);
});

test("items are capped with a truncated count", () => {
  const counties = {};
  for (let i = 0; i < MAX_ITEMS + 5; i++) counties[String(10000 + i)] = rec("yes");
  const b = layer("2026-01-08", counties);
  const e = changeEntry(null, b, diffLayer(null, b), place);
  assert.equal(e.items.length, MAX_ITEMS);
  assert.equal(e.truncated, 5);
});

test("same asOf replaces, newest first, capped, first flag kept", () => {
  let list = [{ asOf: "2026-01-01", title: "T", first: true, totals: {} }];
  list = addEntry(list, { asOf: "2026-01-01", title: "T", totals: { changed: 1 }, items: [] });
  assert.equal(list.length, 1);
  assert.equal(list[0].first, true);
  assert.deepEqual(list[0].totals, { changed: 1 });
  list = addEntry(list, { asOf: "2026-01-08", title: "T", totals: {}, items: [] });
  list = addEntry(list, { asOf: "2026-01-08", title: "T2", totals: {}, items: [] });
  assert.deepEqual(list.map((e) => [e.asOf, e.title]), [["2026-01-08", "T2"], ["2026-01-01", "T"]]);
  for (let i = 10; i < 80; i++) list = addEntry(list, { asOf: `2027-01-${String(i).padStart(2, "0")}`, title: "T", totals: {}, items: [] });
  assert.equal(list.length, MAX_ENTRIES);
});

test("recordChanges: first entry, then only real changes; re-running changes nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "changes-"));
  try {
    const a = layer("2026-01-01", { 48001: rec("no") });
    assert.equal(recordChanges(dir, a, a, diffLayer(a, a), place), "first");
    assert.deepEqual(readChanges(dir, "x"), [{ asOf: "2026-01-01", title: "Test layer", first: true, totals: { added: 0, removed: 0, changed: 0, counties: 1 } }]);
    assert.equal(recordChanges(dir, a, a, diffLayer(a, a), place), null);
    const b = layer("2026-01-08", { 48001: rec("yes") });
    assert.equal(recordChanges(dir, a, b, diffLayer(a, b), place), "added");
    assert.equal(recordChanges(dir, b, b, diffLayer(b, b), place), null);
    assert.deepEqual(readChanges(dir, "x").map((e) => e.asOf), ["2026-01-08", "2026-01-01"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
