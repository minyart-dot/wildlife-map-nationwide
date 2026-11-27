// "Helpful products" (affiliate links) shown under the active layer in the details panel.
//
// Data: packages/layers/src/products.json, shared by every site and loaded lazily as its own small
// chunk (`loadProducts` in @wildlife/layers). Schema: ./products.schema.json.
// Products never change layer data.
import { isCommentKey, isHttpsUrl, isObject, nonEmpty } from "./shared";

export interface Product {
  name: string;
  /** https only; goes straight to the seller. */
  url: string;
  note?: string;
}

export interface ProductsFile {
  disclosure: string;
  products: Record<string, Product[]>;
}

/** At most this many products per layer (keeps the panel short). */
export const MAX_PRODUCTS = 3;
export const PRODUCT_KEYS = ["name", "url", "note"] as const;

/** Problems with one product entry (empty = fine). */
export function productProblems(p: unknown): string[] {
  if (!isObject(p)) return ["entry must be an object"];
  const out: string[] = [];
  for (const k of Object.keys(p)) if (!isCommentKey(k) && !(PRODUCT_KEYS as readonly string[]).includes(k)) out.push(`unknown field "${k}"`);
  if (!nonEmpty(p.name, 80)) out.push("name is required (max 80 characters)");
  if (!isHttpsUrl(p.url)) out.push("url must be a full https:// link");
  if (p.note !== undefined && !nonEmpty(p.note, 140)) out.push("note must be text (max 140 characters)");
  return out;
}

/** Problems with products.json (empty = fine). `layers` = known layer ids, when given. */
export function validateProductsFile(json: unknown, opts: { layers?: Set<string> } = {}): string[] {
  if (!isObject(json)) return ["file must be a JSON object"];
  const out: string[] = [];
  for (const k of Object.keys(json)) if (!isCommentKey(k) && k !== "disclosure" && k !== "products") out.push(`unknown top-level field "${k}"`);
  if (!nonEmpty(json.disclosure, 300)) out.push('"disclosure" is required: it is shown beside every product row');
  if (!isObject(json.products)) return [...out, '"products" must be an object of layer id -> list (use {} for none)'];
  for (const [layer, list] of Object.entries(json.products)) {
    if (isCommentKey(layer)) continue;
    if (opts.layers && !opts.layers.has(layer)) out.push(`products.${layer}: not a known layer id`);
    if (!Array.isArray(list)) {
      out.push(`products.${layer}: must be a list`);
      continue;
    }
    if (list.length > MAX_PRODUCTS) out.push(`products.${layer}: at most ${MAX_PRODUCTS} products per layer`);
    list.forEach((p, i) => productProblems(p).forEach((e) => out.push(`products.${layer}[${i}]: ${e}`)));
  }
  return out;
}

/** Products for one layer (well-formed entries only, at most 3) plus the disclosure, or null if none. */
export function productsFor(file: unknown, layerId: string | null | undefined): { disclosure: string; items: Product[] } | null {
  if (!layerId || isCommentKey(layerId) || !isObject(file) || !nonEmpty(file.disclosure, 300) || !isObject(file.products)) return null;
  const list = file.products[layerId];
  if (!Array.isArray(list)) return null;
  const items = list.filter((p): p is Product => productProblems(p).length === 0).slice(0, MAX_PRODUCTS);
  return items.length ? { disclosure: file.disclosure, items } : null;
}
