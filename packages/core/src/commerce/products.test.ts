import { describe, expect, it } from "vitest";
import { MAX_PRODUCTS, productsFor, validateProductsFile } from "./products";

// Test fixtures only (example.com); real products live in packages/layers/src/products.json.
const disclosure = "We may earn a commission.";
const item = (n: number) => ({ name: `Item ${n}`, url: `https://example.com/${n}` });

describe("productsFor", () => {
  it("returns null when there is nothing to show", () => {
    expect(productsFor(null, "feral_hogs")).toBeNull();
    expect(productsFor({ disclosure, products: {} }, "feral_hogs")).toBeNull();
    expect(productsFor({ disclosure, products: { feral_hogs: [] } }, "feral_hogs")).toBeNull();
    expect(productsFor({ disclosure, products: { drought: [item(1)] } }, "feral_hogs")).toBeNull();
    expect(productsFor({ disclosure, products: { feral_hogs: [item(1)] } }, null)).toBeNull();
  });

  it("never shows products without the disclosure", () => {
    expect(productsFor({ products: { feral_hogs: [item(1)] } }, "feral_hogs")).toBeNull();
    expect(productsFor({ disclosure: " ", products: { feral_hogs: [item(1)] } }, "feral_hogs")).toBeNull();
  });

  it("returns at most 3 well-formed items for the layer, with the disclosure", () => {
    const list = [item(1), { name: "Bad", url: "http://example.com/" }, item(2), item(3), item(4)];
    const got = productsFor({ disclosure, products: { feral_hogs: list } }, "feral_hogs");
    expect(got?.disclosure).toBe(disclosure);
    expect(got?.items.map((p) => p.name)).toEqual(["Item 1", "Item 2", "Item 3"]);
    expect(MAX_PRODUCTS).toBe(3);
  });
});

describe("validateProductsFile", () => {
  it("accepts the empty shipped shape", () => {
    expect(validateProductsFile({ $schema: "x", _about: "y", disclosure, products: {} })).toEqual([]);
  });

  it("reports bad fields", () => {
    const layers = new Set(["feral_hogs"]);
    expect(validateProductsFile({ products: {} })).toContain('"disclosure" is required: it is shown beside every product row');
    expect(validateProductsFile({ disclosure, products: { bears: [item(1)] } }, { layers })).toEqual(["products.bears: not a known layer id"]);
    expect(validateProductsFile({ disclosure, products: { feral_hogs: [item(1), item(2), item(3), item(4)] } })).toEqual([
      "products.feral_hogs: at most 3 products per layer",
    ]);
    expect(validateProductsFile({ disclosure, products: { feral_hogs: [{ name: "x", url: "http://example.com" }] } })).toEqual([
      "products.feral_hogs[0]: url must be a full https:// link",
    ]);
    expect(validateProductsFile({ disclosure, products: { feral_hogs: [{ ...item(1), price: 3 }] } })).toEqual(['products.feral_hogs[0]: unknown field "price"']);
  });
});
