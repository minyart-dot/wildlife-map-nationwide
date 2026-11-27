import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePage } from "../layers/screwworm.mjs";
import { fipsForAll } from "../lib/counties.mjs";

// Text as it appeared on the TAHC page (2026-11-27), after tags were stripped.
const PAGE = `Animal Guidance NOTICE: There are currently movement restrictions in place due to an established New World Screwworm Infested Zone in parts of the following Texas counties: Andrews, Atascosa, Bandera, Brewster, Brooks, Cameron, Crockett, Culberson, Dimmit, Duval, Edwards, El Paso, Fisher, Frio, Goliad, Hidalgo, Hudspeth, Irion, Jeff Davis, Jim Hogg, Jim Wells, Kenedy, La Salle, Live Oak, Martin, McMullen, Medina, Midland, Mitchell, Nolan, Pecos, Presidio, Reagan, Reeves, Schleicher, Scurry, Starr, Sutton, Terrell, Uvalde, Val Verde, Webb, Willacy, Zapata, Zavala. According to the Executive Director Orders issued, all warm-blooded animals ... Current Executive Director Orders 11/25 TAHC Executive Director Order - Atascosa, La Salle, Live Oak, and McMullen Counties 11/25 TAHC Modified Executive Director Order - Dimmit, Frio, La Salle, and Zavala Counties 11/23 TAHC Executive Director Order - Hidalgo County 10/21 TAHC Second Modified Executive Director Order - Pecos and Terrell Counties`;

test("parses the TAHC infested-zone notice into 45 Texas counties", () => {
  const { names, orders } = parsePage(PAGE);
  assert.equal(names.length, 45);
  assert.equal(names[0], "Andrews");
  assert.equal(names.at(-1), "Zavala");
  assert.equal(fipsForAll("TX", names).length, 45);
  assert.equal(orders.length, 4);
  assert.equal(orders[2], "11/23 TAHC Executive Director Order - Hidalgo County");
});

test("fails loudly if the notice disappears", () => {
  assert.throws(() => parsePage("Some other page"), /format changed/);
});
