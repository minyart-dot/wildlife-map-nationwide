import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTIES, fipsFor, countiesInState } from "../lib/counties.mjs";

test("reference has every county equivalent in 50 states + DC", () => {
  assert.equal(COUNTIES.length, 3144);
  assert.equal(countiesInState("TX").length, 254);
  assert.equal(countiesInState("Texas").length, 254);
  assert.equal(new Set(COUNTIES.map((c) => c.st)).size, 51);
});

test("spelling variants", () => {
  assert.equal(fipsFor("TX", "DeWitt"), "48123");
  assert.equal(fipsFor("TX", "De Witt County"), "48123");
  assert.equal(fipsFor("IL", "DeWitt"), "17039");
  assert.equal(fipsFor("FL", "Saint Johns"), "12109");
  assert.equal(fipsFor("FL", "St. Johns County"), "12109");
  assert.equal(fipsFor("NM", "Dona Ana"), "35013");
  assert.equal(fipsFor("NM", "Doña Ana County"), "35013");
  assert.equal(fipsFor("TX", "La Salle"), "48283");
  assert.equal(fipsFor("IL", "La Salle"), "17099");
  assert.equal(fipsFor("MO", "Ste. Genevieve"), "29186");
  assert.equal(fipsFor("MO", "Sainte Genevieve County"), "29186");
});

test("Louisiana parishes and Alaska boroughs", () => {
  assert.equal(fipsFor("LA", "Orleans"), "22071");
  assert.equal(fipsFor("LA", "Orleans Parish"), "22071");
  assert.equal(fipsFor("LA", "St. Tammany Parish"), "22103");
  assert.equal(fipsFor("AK", "Fairbanks North Star Borough"), "02090");
  assert.equal(fipsFor("AK", "Juneau"), "02110");
  assert.equal(fipsFor("AK", "Wade Hampton"), "02158");
});

test("independent cities vs counties", () => {
  assert.equal(fipsFor("VA", "Richmond city"), "51760");
  assert.equal(fipsFor("VA", "Richmond County"), "51159");
  assert.throws(() => fipsFor("VA", "Richmond"), /ambiguous/);
  assert.equal(fipsFor("VA", "Norfolk"), "51710");
  assert.equal(fipsFor("MO", "St. Louis city"), "29510");
  assert.equal(fipsFor("MO", "Saint Louis County"), "29189");
  assert.equal(fipsFor("MD", "Baltimore city"), "24510");
  assert.equal(fipsFor("VA", "Bedford city"), "51019");
});

test("renamed counties and Connecticut", () => {
  assert.equal(fipsFor("SD", "Shannon County"), "46102");
  assert.equal(fipsFor("SD", "Oglala Lakota"), "46102");
  assert.throws(() => fipsFor("CT", "Hartford County"), /planning regions/);
  assert.equal(fipsFor("CT", "Capitol Planning Region"), "09110");
});

test("unknown names fail loudly", () => {
  assert.throws(() => fipsFor("TX", "Atlantis"), /No county/);
  assert.throws(() => fipsFor("ZZ", "Harris"), /Unknown state/);
});
