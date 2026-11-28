import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFeeds, feedItems, pubDate, renderRss, xmlEsc } from "../lib/feeds.mjs";
import { renderCountyPage } from "../lib/county-pages.mjs";

const site = { name: "Test <Map> & Co", disclaimer: "Not legal advice: confirm with the agency.", theme: { primary: "#1f6f5c" }, layers: ["sw"] };
const changes = [
  {
    asOf: "2026-11-25",
    title: "New World screwworm",
    totals: { added: 0, removed: 0, changed: 3, counties: 254 },
    items: [
      { fips: "48271", county: "Kinney County", st: "TX", from: "Not on list", to: "Infested zone in part of county" },
      { fips: "48323", county: "Maverick County", st: "TX", from: "Not on list", to: "Infested <zone>" },
      { fips: "35013", county: "Doña Ana County", st: "NM", from: "No data", to: "Not on list" },
    ],
  },
  { asOf: "2026-11-18", title: "New World screwworm", totals: { added: 0, removed: 0, changed: 0, counties: 254 }, items: [] },
  { asOf: "2026-11-01", title: "New World screwworm", first: true, totals: { added: 0, removed: 0, changed: 0, counties: 254 } },
];
const layer = { id: "sw", title: "New World screwworm", changes, sources: { tahc: { title: "TAHC notice", url: "https://example.gov/a?b=1&c=2" } } };
const states = [
  { st: "TX", state: "Texas" },
  { st: "NM", state: "New Mexico" },
  { st: "DC", state: "District of Columbia" },
];

test("pubDate is noon UTC on the asOf day (deterministic)", () => {
  assert.equal(pubDate("2026-11-25"), "Wed, 25 Nov 2026 12:00:00 GMT");
});

test("national items: titles, escaped county lines, source and disclaimer", () => {
  const items = feedItems(layer, { disclaimer: site.disclaimer });
  assert.deepEqual(items.map((i) => i.title), [
    "New World screwworm: 3 counties changed (as of Nov 25, 2026)",
    "New World screwworm: updated, no county changes (as of Nov 18, 2026)",
    "New World screwworm: layer published (as of Nov 1, 2026)",
  ]);
  assert.deepEqual(items.map((i) => i.guid), ["sw-2026-11-25", "sw-2026-11-18", "sw-2026-11-01"]);
  assert.match(items[0].description, /<li>Kinney County, TX: Not on list → Infested zone in part of county<\/li>/);
  assert.match(items[0].description, /Infested &lt;zone&gt;/);
  assert.match(items[0].description, /href="https:\/\/example.gov\/a\?b=1&amp;c=2"/);
  assert.match(items[0].description, /Not legal advice/);
});

test("state items keep only that state's counties; first entry appears everywhere", () => {
  const tx = feedItems(layer, { st: "TX", state: "Texas" });
  assert.deepEqual(tx.map((i) => i.title), [
    "New World screwworm: 2 Texas counties changed (as of Nov 25, 2026)",
    "New World screwworm: layer published (as of Nov 1, 2026)",
  ]);
  assert.equal(tx[0].guid, "sw-2026-11-25-tx");
  assert.doesNotMatch(tx[0].description, /Doña Ana/);
  const nm = feedItems(layer, { st: "NM", state: "New Mexico" });
  assert.equal(nm[0].title, "New World screwworm: 1 New Mexico county changed (as of Nov 25, 2026)");
  const dc = feedItems(layer, { st: "DC", state: "District of Columbia" });
  assert.deepEqual(dc.map((i) => i.guid), ["sw-2026-11-01-dc"]);
});

test("buildFeeds: one feed per layer, per state and all.xml; relative links without a URL", () => {
  const files = buildFeeds({ site, layers: [layer], states, statePages: new Set(["tx"]) });
  assert.deepEqual(Object.keys(files).sort(), ["feeds/all.xml", "feeds/sw.xml", "feeds/sw/dc.xml", "feeds/sw/nm.xml", "feeds/sw/tx.xml"]);
  assert.match(files["feeds/sw.xml"], /<link>\.\.\/\?layer=sw<\/link>/);
  assert.match(files["feeds/sw/tx.xml"], /<link>\.\.\/\.\.\/county\/tx\/<\/link>/);
  assert.match(files["feeds/sw/nm.xml"], /<link>\.\.\/\.\.\/\?layer=sw<\/link>/);
  assert.match(files["feeds/all.xml"], /<title>Test &lt;Map&gt; &amp; Co updates<\/title>/);
  assert.doesNotMatch(files["feeds/sw.xml"], /atom:link/);
  for (const xml of Object.values(files)) {
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0"/);
    assert.equal((xml.match(/<item>/g) ?? []).length, (xml.match(/<\/item>/g) ?? []).length);
    // No raw markup inside text: every "<" starts a known element.
    for (const tag of xml.match(/<\/?([a-zA-Z:?]+)/g)) assert.ok(/^<\/?(\?xml|rss|channel|title|link|description|language|atom:link|lastBuildDate|ttl|item|guid|pubDate)$/.test(tag), tag);
  }
  // Deterministic.
  assert.deepEqual(buildFeeds({ site, layers: [layer], states, statePages: new Set(["tx"]) }), files);
});

test("buildFeeds: absolute links and self link with a site URL", () => {
  const files = buildFeeds({ site, layers: [layer], states, baseUrl: "https://map.example", statePages: new Set(["tx"]) });
  assert.match(files["feeds/sw.xml"], /<link>https:\/\/map.example\/\?layer=sw<\/link>/);
  assert.match(files["feeds/sw/tx.xml"], /<atom:link href="https:\/\/map.example\/feeds\/sw\/tx.xml" rel="self"/);
  assert.match(files["feeds/all.xml"], /<lastBuildDate>Wed, 25 Nov 2026 12:00:00 GMT<\/lastBuildDate>/);
});

test("renderRss escapes everything", () => {
  const xml = renderRss({ title: "a & b", link: "x?a=1&b=2", description: "<p>", items: [{ title: "<t>", guid: "g'1", asOf: "2026-01-02", description: "<b>&amp;</b>" }] });
  assert.match(xml, /<title>a &amp; b<\/title>/);
  assert.match(xml, /<link>x\?a=1&amp;b=2<\/link>/);
  assert.match(xml, /<description>&lt;b&gt;&amp;amp;&lt;\/b&gt;<\/description>/);
  assert.equal(xmlEsc(`"'`), "&quot;&apos;");
});

test("county pages link each layer to its state feed", () => {
  const county = { fips: "48271", name: "Kinney", full: "Kinney County", st: "TX", state: "Texas" };
  const data = { id: "sw", title: "New World screwworm", asOf: "2026-11-25", refresh: "daily", categories: [], counties: {}, sources: {} };
  const html = renderCountyPage({ site, county, layers: [{ id: "sw", data }], links: [], slug: "kinney-county", feedIds: new Set(["sw"]), now: new Date("2026-11-25") });
  assert.match(html, /<a href="\.\.\/\.\.\/\.\.\/feeds\/sw\/tx\.xml" type="application\/rss\+xml" title="Paste this link[^"]*">Follow changes in Texas<\/a>/);
  const none = renderCountyPage({ site, county, layers: [{ id: "sw", data }], links: [], slug: "kinney-county", now: new Date("2026-11-25") });
  assert.doesNotMatch(none, /feeds\//);
});
