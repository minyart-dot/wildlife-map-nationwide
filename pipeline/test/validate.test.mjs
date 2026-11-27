import { test } from "node:test";
import assert from "node:assert/strict";
import { validateLayer, diffLayer } from "../lib/validate.mjs";
import feralHogs from "../layers/feral_hogs.mjs";

const base = () => ({
  id: "test_layer",
  title: "Test",
  group: "Wildlife",
  asOf: "2026-11-27",
  refresh: "annual",
  categories: [{ code: "p", label: "Present", color: "#1D9E75" }],
  counties: { "48029": { code: "p", confidence: "official", source: "s1", updated: "2026-11-27" } },
  points: [],
  sources: { s1: { title: "Src", url: "https://example.gov", retrieved: "2026-11-27" } },
});

test("a valid layer passes", () => assert.deepEqual(validateLayer(base()), []));

test("feral hogs seed passes", () => assert.deepEqual(validateLayer(feralHogs()), []));

test("catches unknown FIPS, undefined category, bad confidence, missing source", () => {
  const l = base();
  l.counties["99999"] = { code: "p", confidence: "official", source: "s1", updated: "2026-11-27" };
  l.counties["48001"] = { code: "zz", confidence: "guess", source: "nope", updated: "2026" };
  const errs = validateLayer(l).join("\n");
  assert.match(errs, /unknown FIPS 99999/);
  assert.match(errs, /code "zz" is not a defined category/);
  assert.match(errs, /confidence must be/);
  assert.match(errs, /source "nope"/);
  assert.match(errs, /updated must be/);
});

test("news points must be marked approximate", () => {
  const l = base();
  l.points = [{ lat: 29.5, lon: -99.5, label: "Sighting", date: "2024-12", confirmed: true, approx: false, source: "s1" }];
  assert.match(validateLayer(l).join("\n"), /approx: true/);
});

test("large changes are flagged for review", () => {
  const prev = base();
  const next = base();
  next.counties["48001"] = { ...next.counties["48029"] };
  const d = diffLayer(prev, next, 0.1);
  assert.equal(d.added.length, 1);
  assert.equal(d.flagged, true);
  assert.equal(diffLayer(null, next).flagged, false);
});
