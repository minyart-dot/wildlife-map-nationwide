import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateLayer } from "../lib/validate.mjs";
import { COUNTIES } from "../lib/counties.mjs";
import huntingRules from "../layers/hunting_rules.mjs";

const agencies = JSON.parse(readFileSync(new URL("../../packages/layers/src/state-agencies.json", import.meta.url), "utf8"));
const THIRD_PARTY = /eregulations\.com|huntinggeek|onxmaps|wikipedia/i;

test("state agency table: one entry per state + DC, official https URLs, verified flag", () => {
  const states = [...new Set(COUNTIES.map((c) => c.st))].sort();
  assert.deepEqual(Object.keys(agencies).sort(), states);
  for (const [st, a] of Object.entries(agencies)) {
    assert.ok(a.agency, `${st} agency`);
    for (const u of [a.home, a.regulations].filter(Boolean)) {
      assert.match(u, /^https:\/\//, `${st} ${u}`);
      assert.doesNotMatch(u, THIRD_PARTY, `${st} ${u}`);
    }
    assert.ok(a.verified === false || /^\d{4}-\d{2}-\d{2}$/.test(a.verified), `${st} verified`);
  }
});

test("hunting_rules: valid, state confidence, every county of every state with a regulations URL", () => {
  const layer = huntingRules();
  assert.deepEqual(validateLayer(layer), []);
  const withRegs = new Set(Object.entries(agencies).filter(([, a]) => a.regulations).map(([st]) => st));
  for (const c of COUNTIES) {
    const r = layer.counties[c.fips];
    if (!withRegs.has(c.st)) {
      assert.equal(r, undefined, `${c.fips} should be No data`);
      continue;
    }
    assert.equal(r.code, "regs");
    assert.equal(r.confidence, "state");
    assert.equal(layer.sources[r.source].url, agencies[c.st].regulations);
    assert.match(r.note, /Not legal advice/);
  }
});
