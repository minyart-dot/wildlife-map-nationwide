import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFrom, binFor } from "../layers/lyme.mjs";
import { validateLayer } from "../lib/validate.mjs";
import { COUNTIES } from "../lib/counties.mjs";

const snap = (cases) => ({
  name: "Lyme disease public use aggregated data with geography, 2022-2023",
  updated: "2026-09-22",
  years: [2022, 2023],
  cases,
  population: Object.fromEntries(COUNTIES.map((c) => [c.fips, { 2022: 100000, 2023: 100000 }])),
});
// Enough counties to pass the completeness guard.
const many = Object.fromEntries(COUNTIES.slice(0, 320).map((c) => [c.fips, { 2022: { Confirmed: 3, Probable: 2 }, 2023: { Confirmed: 1 } }]));

test("bins", () => {
  assert.equal(binFor(0), "r0");
  assert.equal(binFor(4.9), "r0");
  assert.equal(binFor(5), "r5");
  assert.equal(binFor(99.9), "r25");
  assert.equal(binFor(250), "r250");
});

test("rate per 100k, averaged over years; valid layer", () => {
  const l = buildFrom(snap({ ...many, "42001": { 2022: { Confirmed: 100, Probable: 50 }, 2023: { Confirmed: 120, Probable: 30 } } }), "2026-11-27");
  assert.deepEqual(validateLayer(l), []);
  assert.equal(l.counties["42001"].code, "r100"); // 150 cases/yr per 100,000
  assert.match(l.counties["42001"].note, /^150 per 100,000 a year · 150 cases\/yr/);
  assert.match(l.counties["42001"].note, /220 confirmed, 80 probable/);
});

test("counties without a published count are left out (No data), never zero", () => {
  const l = buildFrom(snap(many), "2026-11-27");
  assert.equal(l.counties["48029"], undefined);
});

test("old Connecticut counties are skipped with a note; unknown FIPS throws; too few counties throws", () => {
  const l = buildFrom(snap({ ...many, "09001": { 2022: { Confirmed: 9 } } }), "2026-11-27");
  assert.match(l.coverageNote, /Connecticut uses 2023 only/);
  assert.throws(() => buildFrom(snap({ ...many, "99999": { 2022: { Confirmed: 1 } } }), "x"), /not in the Census reference/);
  assert.throws(() => buildFrom(snap({ "42001": { 2022: { Confirmed: 1 } } }), "x"), /refusing/);
});

test("Connecticut planning regions average over the years they appear in", () => {
  const l = buildFrom(snap({ ...many, "09110": { 2023: { Probable: 500 } }, "09001": { 2022: { Probable: 400 } } }), "2026-11-27");
  assert.match(l.counties["09110"].note, /^500 per 100,000 a year · 500 cases\/yr on average in 2023 \(all reported as probable/);
});
