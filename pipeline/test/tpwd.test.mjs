import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCountyPage, parseSpecies, saveSnapshot, slugFor, snapshotFor, speciesBlocks, textOf, tidy } from "../lib/tpwd.mjs";
import { validateLayer } from "../lib/validate.mjs";
import buildDeer, { classify as classifyDeer, normalizeBag } from "../layers/tx_deer.mjs";
import buildTurkey, { classify as classifyTurkey } from "../layers/tx_turkey.mjs";
import buildDove, { classify as classifyDove } from "../layers/tx_dove.mjs";

// Excerpts of TPWD Outdoor Annual county pages (text form), fetched 2026-11-27:
// Bexar (dove zone split along IH 10 / US 90 / Loop 1604), Travis (deer zones east/west of IH 35
// with no zone name, turkey split), El Paso (no deer or turkey block), Bowie (repeated turkey
// "Bag Limit", "There is no season south of US 82", dove split along IH 30).
const here = dirname(fileURLToPath(import.meta.url));
const fx = join(here, "fixtures", "tpwd");
const PAGES = new Map(
  readdirSync(fx).map((f) => {
    const [first, ...rest] = readFileSync(join(fx, f), "utf8").split("\n");
    return [f.slice(0, 5), { url: first.slice(5), text: rest.join("\n") }];
  })
);
const page = (fips) => parseCountyPage(PAGES.get(fips).text);

test("slug rule", () => {
  assert.equal(slugFor("Bexar"), "bexar");
  assert.equal(slugFor("Jim Hogg"), "jim-hogg");
  assert.equal(slugFor("La Salle"), "la-salle");
});

test("textOf puts block elements on their own lines", () => {
  assert.equal(textOf("<div>White-tailed Deer</div><span>+</span><p>Oct. 3 &ndash; Nov. 6, 2026</p><script>x()</script>"), "White-tailed Deer + \nOct. 3 – Nov. 6, 2026");
});

test("parses the header and species blocks", () => {
  const p = page("48029");
  assert.equal(p.seasonYear, "2026-2027");
  assert.equal(p.countySeat, "San Antonio");
  for (const s of ["White-tailed Deer", "Wild Turkey", "Dove", "Duck"]) assert.ok(p.species[s], s);
  assert.equal(page("48141").species["White-tailed Deer"], undefined);
  assert.equal(page("48141").species["Wild Turkey"], undefined);
});

test("deer block: zone, bag, seasons with sub-labels and season notes", () => {
  const deer = page("48029").species["White-tailed Deer"];
  assert.deepEqual(deer.notes, ["Archery Endorsement Required for Archery Hunting"]);
  assert.equal(deer.zones.length, 1);
  const [z] = deer.zones;
  assert.equal(z.zone, "North Zone");
  assert.equal(z.sections[0].bag, "5 deer, no more than 2 bucks, all seasons combined.");
  assert.deepEqual(
    z.sections[0].seasons.map((s) => [s.label, s.dates]),
    [
      ["Archery Only", ["Oct. 3 - Nov. 6, 2026"]],
      ["General Season", ["Nov. 7, 2026 - Jan. 3, 2027"]],
      ["Youth-Only", ["Oct. 30 - Nov. 1, 2026", "Jan. 4 - 17, 2027"]],
      ["Special Late", ["Jan. 4 - 17, 2027"]],
    ]
  );
  assert.match(z.sections[0].seasons[3].notes[0], /^Special Late Season: During the Special Late Season/);
  assert.match(z.sections[0].notes[0], /^MLDP: /);
});

test("deer zones given only as areas (Travis: east / west of IH 35)", () => {
  const deer = page("48453").species["White-tailed Deer"];
  assert.deepEqual(deer.zones.map((z) => z.zone), ["East of IH 35", "West of IH 35"]);
  assert.equal(deer.zones[1].sections[0].bag, "5 deer, no more than 2 bucks.");
});

test("turkey: sections grouped by area; repeated bag limit kept once; lone link lines", () => {
  const t = page("48037").species["Wild Turkey"];
  assert.equal(t.zones.length, 1);
  const [z] = t.zones;
  assert.equal(z.zone, "North of US 82");
  assert.equal(z.sections[0].name, "Spring");
  assert.equal(z.sections[0].bag, "1 turkey. Gobblers only.");
  assert.ok(z.sections[0].notes.includes("Report online"));
  assert.ok(z.sections[0].notes.includes("Note: There is no season south of US 82."));
  const bexar = page("48029").species["Wild Turkey"].zones;
  assert.deepEqual(bexar.map((z) => [z.zone, z.sections.map((s) => s.name)]), [["North Zone", ["Fall", "Spring"]]]);
});

test("dove: zone boundaries and the regular-season daily bag", () => {
  const d = page("48029").species.Dove;
  assert.deepEqual(
    d.zones.map((z) => [z.zone, z.boundary]),
    [
      ["Central Zone", "North of IH 10, north of U.S. Highway 90, north of Loop 1604."],
      ["South Zone", "South of IH 10, south of U.S. Highway 90, south/east of Loop 1604."],
    ]
  );
  // TPWD lists no regular-season daily bag under Central Zone; it is not borrowed from falconry.
  assert.equal(d.zones[0].sections[0].bag, undefined);
  assert.equal(d.zones[0].sections[0].seasons[1].bag, "3 in the aggregate");
  assert.match(d.zones[1].sections[0].bag, /^15 white-winged, mourning and white-tipped doves/);
});

test("deer bag limit normalization", () => {
  const n = (s) => normalizeBag(s).label;
  assert.equal(n("5 deer, no more than 2 bucks, all seasons combined."), "5 deer, no more than 2 bucks");
  assert.equal(n("5 deer, no more than two bucks"), "5 deer, no more than 2 bucks");
  assert.equal(n("5 (no more than 2 bucks, all seasons combined)."), "5 deer, no more than 2 bucks");
  assert.equal(n("4 deer, no more than 2 bucks, and no more than 2 antlerless, all seasons combined."), "4 deer, no more than 2 bucks and 2 antlerless");
  assert.equal(n("4 deer, no more than two antlerless and no more than two bucks."), "4 deer, no more than 2 bucks and 2 antlerless");
  assert.equal(n("5 deer, no more than 1 buck, all seasons combined."), "5 deer, no more than 1 buck");
  assert.equal(normalizeBag("5 deer, no more than three bucks.").code, "5d3b");
  assert.throws(() => normalizeBag("Bag limit varies"), /Unrecognised/);
});

test("classification and note format", () => {
  const deer = (f) => classifyDeer(parseSpecies(speciesBlocks(PAGES.get(f).text)["White-tailed Deer"] ?? []));
  const bexar = deer("48029");
  assert.equal(bexar.kind, "bag");
  assert.equal(bexar.bag.label, "5 deer, no more than 2 bucks");
  assert.equal(
    bexar.note,
    "North Zone · 5 deer, no more than 2 bucks · Archery Only Oct. 3 – Nov. 6, 2026 · General Nov. 7, 2026 – Jan. 3, 2027 · Youth-Only Oct. 30 – Nov. 1, 2026; Jan. 4 – 17, 2027 · Special Late (antlerless and unbranched bucks only) Jan. 4 – 17, 2027"
  );
  const travis = deer("48453");
  assert.equal(travis.kind, "split");
  assert.match(travis.note, /^East of IH 35 · 4 deer, no more than 2 bucks and 2 antlerless · antler restrictions .* \| West of IH 35 · 5 deer, no more than 2 bucks · /);
  assert.match(travis.note, /General Nov\. 7, 2026 – Jan\. 3, 2027 \(Nov\. 14-29, antlerless deer by hunting license tag\)/);
  assert.equal(deer("48141").kind, "none");

  const turkey = (f) => classifyTurkey(parseSpecies(speciesBlocks(PAGES.get(f).text)["Wild Turkey"] ?? [])).code;
  assert.equal(turkey("48029"), "fs");
  assert.equal(turkey("48453"), "split"); // spring in two areas
  assert.equal(turkey("48037"), "split"); // no season south of US 82
  assert.equal(turkey("48141"), "none");
  assert.match(classifyTurkey(parseSpecies(speciesBlocks(PAGES.get("48037").text)["Wild Turkey"])).note, /^Spring \(North of US 82\): 1 turkey, gobblers only · .* · Spring Season Apr\. 22 – May 14, 2027 · There is no season south of US 82\.$/);

  const dove = (f) => classifyDove(parseSpecies(speciesBlocks(PAGES.get(f).text).Dove));
  assert.equal(dove("48029").code, "split");
  assert.equal(dove("48037").code, "split");
  assert.equal(dove("48141").code, "north");
  assert.equal(dove("48453").code, "central");
  assert.equal(tidy("4 turkeys. Gobblers or Bearded Hens."), "4 turkeys, gobblers or bearded hens");
});

test("snapshot keeps one species' lines verbatim; missing block = []", () => {
  const snap = snapshotFor("White-tailed Deer", PAGES);
  assert.equal(snap.seasonYear, "2026-2027");
  assert.deepEqual(Object.keys(snap.counties), ["48029", "48037", "48141", "48453"]);
  assert.deepEqual(snap.counties["48141"], []);
  assert.equal(snap.counties["48029"][1], "North Zone");
});

test("layers build from a snapshot and pass validation", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tpwd-raw-"));
  process.env.PIPELINE_RAW_ROOT = dir;
  try {
    await saveSnapshot("tx_deer", "White-tailed Deer", PAGES);
    await saveSnapshot("tx_turkey", "Wild Turkey", PAGES);
    await saveSnapshot("tx_dove", "Dove", PAGES);
    const deer = buildDeer(), turkey = buildTurkey(), dove = buildDove();
    for (const l of [deer, turkey, dove]) {
      assert.deepEqual(validateLayer(l), [], l.id);
      assert.equal(l.counties["48029"].confidence, "official");
      assert.match(l.coverageNote, /Not legal advice/);
      assert.match(l.description, /^2026–2027 regulation year/);
      assert.equal(l.title.endsWith("(2026–27)"), true);
    }
    assert.deepEqual(deer.categories.map((c) => c.label), ["5 deer, no more than 2 bucks", "4 deer, no more than 2 bucks and 2 antlerless", "Split county (see details)", "No open season (none listed)"]);
    assert.equal(deer.categories.find((c) => c.code === "split").pattern, "hatch");
    assert.equal(deer.categories.find((c) => c.code === "none").color, "neutral");
    assert.equal(deer.counties["48141"].code, "none");
    assert.match(deer.counties["48029"].note, /^2026–2027 season: North Zone · 5 deer/);
    assert.deepEqual(Object.fromEntries(Object.entries(dove.counties).map(([f, r]) => [f, r.code])), { 48029: "split", 48037: "split", 48141: "north", 48453: "central" });
    assert.ok(!turkey.counties["48283"], "a county without a page has no record (No data)");
  } finally {
    delete process.env.PIPELINE_RAW_ROOT;
    rmSync(dir, { recursive: true, force: true });
  }
});
