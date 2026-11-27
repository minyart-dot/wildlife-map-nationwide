// Write the county reference list (pipeline/reference/counties.json format) from counties.geojson.
// Usage: node tiles/counties-ref.mjs <counties.geojson> <out.json> <source-name>
import { readFileSync, writeFileSync } from "node:fs";

const [input, output, sourceName] = process.argv.slice(2);
const g = JSON.parse(readFileSync(input, "utf8"));
const rows = g.features.map((f) => f.properties).sort((a, b) => a.fips.localeCompare(b.fips));
const lines = rows.map((c) => "  " + JSON.stringify([c.fips, c.name, c.full, c.st, c.state]));
const about = `All ${rows.length.toLocaleString("en-US")} counties and county equivalents in the 50 states + DC, from U.S. Census Bureau cartographic boundary file ${sourceName}. Columns: fips, name, full name, state abbreviation, state name. Regenerate with tiles/build.sh (tiles/out/counties.json) when the Census year changes.`;
writeFileSync(
  output,
  `{\n"_about": ${JSON.stringify(about)},\n"columns": ["fips","name","full","st","state"],\n"counties": [\n${lines.join(",\n")}\n]\n}\n`
);
console.log(`Wrote ${rows.length} counties to ${output}`);
