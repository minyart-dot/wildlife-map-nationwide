// Checks the real, committed sponsor and product files, so a bad edit fails `npm test` (and CI).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LAYERS } from "@wildlife/layers";
import { SPONSOR_KEYS, validateSponsorsFile } from "./sponsors";
import { PRODUCT_KEYS, validateProductsFile } from "./products";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const readJson = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));
const sites = readdirSync(join(root, "sites")).filter((d) => !d.startsWith("_") && !d.startsWith(".") && existsSync(join(root, "sites", d, "site.config.ts")));

const reference = readJson(join(root, "pipeline/reference/counties.json")) as { counties: string[][] };
const counties = new Set(reference.counties.map((c) => c[0]));
const states = new Set(reference.counties.map((c) => c[3]));

/** Layer ids in the registry plus every id a site lists (sites may list layers not built yet). */
async function knownLayers(): Promise<Set<string>> {
  const ids = new Set(Object.keys(LAYERS));
  for (const site of sites) {
    const mod = (await import(/* @vite-ignore */ join(root, "sites", site, "site.config.ts"))) as { default: { layers: string[] } };
    mod.default.layers.forEach((l) => ids.add(l));
  }
  return ids;
}

describe("committed sponsor files", () => {
  it("found the sites", () => {
    expect(sites.length).toBeGreaterThan(0);
    expect(counties.size).toBeGreaterThan(3000);
    expect(states.size).toBe(51);
  });

  it.each(sites)("sites/%s/sponsors.json is valid (or absent)", async (site) => {
    const file = join(root, "sites", site, "sponsors.json");
    if (!existsSync(file)) return;
    const layers = await knownLayers();
    const logoExists = (p: string) => existsSync(join(root, "sites", site, "public", p));
    expect(validateSponsorsFile(readJson(file), { counties, states, layers, logoExists })).toEqual([]);
  });
});

describe("committed products file", () => {
  it("packages/layers/src/products.json is valid", async () => {
    const layers = await knownLayers();
    expect(validateProductsFile(readJson(join(root, "packages/layers/src/products.json")), { layers })).toEqual([]);
  });
});

describe("JSON Schemas stay in step with the validators", () => {
  it("sponsors.schema.json lists the same fields", () => {
    const schema = readJson(fileURLToPath(new URL("./sponsors.schema.json", import.meta.url))) as any;
    expect(Object.keys(schema.properties.sponsors.items.properties).sort()).toEqual([...SPONSOR_KEYS].sort());
  });
  it("products.schema.json lists the same fields", () => {
    const schema = readJson(fileURLToPath(new URL("./products.schema.json", import.meta.url))) as any;
    expect(Object.keys(schema.properties.products.additionalProperties.items.properties).sort()).toEqual([...PRODUCT_KEYS].sort());
  });
});
