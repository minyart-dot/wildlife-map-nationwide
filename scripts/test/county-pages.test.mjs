import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assignSlugs, esc, mapHref, renderCountyPage, renderRobots, renderSitemap, renderStatePage, siteBaseUrl, slugify, topicList,
} from "../lib/county-pages.mjs";
import { countyOgSvg } from "../lib/og-image.mjs";
import { encodePalettePng } from "../lib/png.mjs";
import { importTs } from "../lib/load-ts.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ref = JSON.parse(readFileSync(join(root, "pipeline", "reference", "counties.json"), "utf8"));
const counties = ref.counties.map(([fips, name, full, st, state]) => ({ fips, name, full, st, state }));

test("every county gets a slug, unique within its state and URL-safe", () => {
  assert.equal(counties.length, 3144);
  const slugs = assignSlugs(counties);
  assert.equal(slugs.size, counties.length);
  const seen = new Set();
  for (const c of counties) {
    const s = slugs.get(c.fips);
    assert.match(s, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${c.fips} ${c.full} -> ${s}`);
    const key = `${c.st}/${s}`;
    assert.ok(!seen.has(key), `duplicate slug ${key}`);
    seen.add(key);
  }
  const by = (fips) => slugs.get(fips);
  assert.equal(by("48029"), "bexar-county");
  assert.equal(by("51760"), "richmond-city");
  assert.equal(by("51159"), "richmond-county");
  assert.equal(by("35013"), "dona-ana-county");
  assert.equal(by("24033"), "prince-georges-county");
});

test("slug clashes inside a state get the FIPS appended; other states keep theirs", () => {
  const s = assignSlugs([
    { fips: "99002", full: "Foo County", st: "ZZ" },
    { fips: "99001", full: "Foo  County", st: "ZZ" },
    { fips: "98001", full: "Foo County", st: "YY" },
  ]);
  assert.equal(s.get("99001"), "foo-county");
  assert.equal(s.get("99002"), "foo-county-99002");
  assert.equal(s.get("98001"), "foo-county");
  assert.equal(slugify("St. Mary's Parish"), "st-marys-parish");
});

const site = {
  name: "Test <Map>",
  description: "Test site",
  theme: { primary: "#1f6f5c" },
  defaultView: { center: [0, 0], zoom: 3 },
  layers: ["hogs", "drought"],
  defaultLayer: "hogs",
  disclaimer: "Not legal advice & stuff.",
};
const layer = (id, title, counties, extra = {}) => ({
  id,
  data: {
    id, title, group: "Wildlife", asOf: "2026-11-27", refresh: "annual",
    categories: [
      { code: "p", label: "Present <confirmed>", color: "#1D9E75" },
      { code: "0", label: "None reported", color: "neutral" },
    ],
    counties,
    sources: { s1: { title: "Agency \"list\" 2024", url: "https://example.gov/a?b=1&c=2", retrieved: "2026-11-27" } },
    ...extra,
  },
});
const fixtureCounty = { fips: "48029", name: "Bexar", full: "Bexar <County>", st: "TX", state: "Texas" };
const now = new Date("2026-12-01T00:00:00Z");

test("county page: status lines, 'No data' wording, escaping and map link", async () => {
  const { linksFor } = await importTs(join(root, "packages", "layers", "src", "index.ts"));
  const html = renderCountyPage({
    site,
    county: fixtureCounty,
    slug: "bexar-county",
    mapLayer: "hogs",
    now,
    links: linksFor(["endangered", "drought"]),
    layers: [
      layer("hogs", "Feral hogs", { 48029: { code: "p", confidence: "regional", source: "s1", updated: "2026-11-27", note: "Note <b>bold</b>" } }),
      layer("drought", "Drought", {}, { coverageNote: "Texas only & more." }),
    ],
  });
  // Raw text never reaches the HTML unescaped.
  assert.ok(!html.includes("<County>") && !html.includes("<confirmed>") && !html.includes("<b>bold</b>") && !html.includes("Test <Map>"));
  assert.ok(html.includes("Bexar &lt;County&gt;, Texas"));
  assert.ok(html.includes("Present &lt;confirmed&gt;"));
  assert.ok(html.includes("https://example.gov/a?b=1&amp;c=2"));
  // Confidence shown in text, plus the swatch pattern cue.
  assert.match(html, /Regional<span class="vh">: Agency describes a region/);
  assert.ok(html.includes('class="sw c-regional"'));
  // Missing record: "No data" with the coverage note; never "none".
  assert.match(html, /<strong>No data<\/strong>/);
  assert.ok(html.includes("Texas only &amp; more."));
  const text = html.slice(html.indexOf("<main>")).replace(/<[^>]+>/g, " ");
  assert.ok(!/\bnone\b/i.test(text), "page must not say 'none' for missing data");
  // Map link, relative to /county/tx/<slug>/.
  assert.ok(html.includes('href="../../../?layer=hogs&amp;county=48029"'));
  assert.ok(html.includes("Open this county on the map"));
  // Links section from the registry.
  assert.ok(html.includes("https://ecos.fws.gov/ecp/report/species-listings-by-current-range-county?fips=48029"));
  assert.ok(html.includes("StateDroughtMonitor.aspx?TX"));
  // Title, disclaimer, licence; no canonical without a base URL; relative og:image.
  assert.match(html, /<title>Feral hogs &amp; drought in Bexar &lt;County&gt;, Texas \| Test &lt;Map&gt;<\/title>/);
  assert.ok(html.includes("Not legal advice &amp; stuff."));
  assert.ok(html.includes("CC BY 4.0"));
  assert.ok(!html.includes('rel="canonical"') && !html.includes("og:url"));
  assert.ok(html.includes('<meta property="og:image" content="../../../og/48029.png">'));
  assert.ok(!html.includes("<script"));
});

test("county page with a base URL has canonical, og:url and absolute og:image", () => {
  const html = renderCountyPage({
    site, county: fixtureCounty, slug: "bexar-county", mapLayer: "hogs", now, links: [],
    layers: [layer("hogs", "Feral hogs", {})], baseUrl: "https://x.pages.dev",
  });
  assert.ok(html.includes('<link rel="canonical" href="https://x.pages.dev/county/tx/bexar-county/">'));
  assert.ok(html.includes('<meta property="og:url" content="https://x.pages.dev/county/tx/bexar-county/">'));
  assert.ok(html.includes('<meta property="og:image" content="https://x.pages.dev/og/48029.png">'));
});

test("stale layers carry a warning", () => {
  const l = layer("hogs", "Feral hogs", {});
  l.data.refresh = "weekly";
  const html = renderCountyPage({ site, county: fixtureCounty, slug: "b", mapLayer: "hogs", now: new Date("2026-12-31T00:00:00Z"), links: [], layers: [l] });
  assert.match(html, /may be out of date/);
});

test("state page lists counties with the map layer's status", () => {
  const l = layer("hogs", "Feral hogs", { 48029: { code: "p", confidence: "official", source: "s1", updated: "2026-11-27" } });
  const html = renderStatePage({
    site, st: "TX", state: "Texas", mainLayer: l, layerTitles: ["Feral hogs"],
    counties: [{ fips: "48029", full: "Bexar County", slug: "bexar-county" }, { fips: "48001", full: "Anderson County", slug: "anderson-county" }],
  });
  assert.ok(html.includes('<a href="bexar-county/">Bexar County</a>'));
  assert.ok(html.includes("Feral hogs: Present &lt;confirmed&gt; (official)"));
  assert.ok(html.includes("Feral hogs: No data"));
});

test("sitemap and robots", () => {
  const xml = renderSitemap("https://x.pages.dev", ["", "county/", "county/tx/bexar-county/"], "2026-11-27");
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.equal((xml.match(/<url>/g) || []).length, 3);
  assert.ok(xml.includes("<loc>https://x.pages.dev/county/tx/bexar-county/</loc><lastmod>2026-11-27</lastmod>"));
  assert.equal(renderRobots(undefined), "User-agent: *\nAllow: /\nDisallow: /admin.html\n");
  assert.match(renderRobots("https://x.pages.dev"), /\nSitemap: https:\/\/x\.pages\.dev\/sitemap\.xml\n$/);
  assert.equal(siteBaseUrl({ url: "https://a.pages.dev/" }, {}), "https://a.pages.dev");
  assert.equal(siteBaseUrl({}, { SITE_URL: "https://b.example" }), "https://b.example");
  assert.equal(siteBaseUrl({}, {}), undefined);
});

test("helpers", () => {
  assert.equal(esc(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  assert.equal(mapHref(3, "hogs", "01001"), "../../../?layer=hogs&county=01001");
  assert.equal(topicList(["Feral hogs", "New World screwworm", "Drought"]), "Feral hogs, New World screwworm & drought");
  assert.equal(topicList(["Feral hogs", "Drought", "Hunting rules", "Wildfire risk to homes"]), "Feral hogs, drought, hunting rules and more");
});

test("share image SVG escapes text and the PNG encoder writes a valid palette PNG", () => {
  const svg = countyOgSvg({ site, county: fixtureCounty, main: layer("hogs", "Feral hogs", {}), others: [] });
  assert.ok(svg.includes("Bexar &lt;County&gt;") && svg.includes("No data") && !svg.includes("<County>"));
  const w = 4, h = 2;
  const rgba = new Uint8Array(w * h * 4).fill(255);
  rgba.set([255, 0, 0, 255], 0);
  return encodePalettePng(rgba, w, h).then((png) => {
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(png.toString("latin1", 12, 16), "IHDR");
    assert.equal(png[25], 3); // palette color type
  });
});
