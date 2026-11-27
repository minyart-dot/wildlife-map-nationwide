// Layer registry. To add a layer: create src/<id>/config.ts and add it below
// (plus pipeline/layers/<id>.mjs, which writes the data). See README "Adding a new layer".
import type { LayerConfig } from "./types";
import drought from "./drought/config";
import endangered from "./endangered/config";
import feral_hogs from "./feral_hogs/config";
import hunting_rules from "./hunting_rules/config";
import lyme from "./lyme/config";
import screwworm from "./screwworm/config";
import tx_deer from "./tx_deer/config";
import tx_dove from "./tx_dove/config";
import tx_turkey from "./tx_turkey/config";
import wildfire from "./wildfire/config";

export type { LayerConfig } from "./types";
// Outside links for the details panel (and the state wildlife agency table behind them).
export { LINKS, STATE_AGENCIES, linksFor, type LinkCounty, type LinkDef, type StateAgency } from "./links";

// "Helpful products" (affiliate links) per layer, shared by every site. Loaded lazily as its own
// small chunk so it never weighs on the main bundle. Shape: packages/core/src/commerce/products.ts.
export { loadLicenses, type StateLicenses, type LicenseNeed, type SourcedFact } from "./licenses";
export const loadProducts = (): Promise<unknown> => import("./products.json").then((m) => m.default);

export const LAYERS: Record<string, LayerConfig> = {
  [drought.id]: drought,
  [endangered.id]: endangered,
  [feral_hogs.id]: feral_hogs,
  [hunting_rules.id]: hunting_rules,
  [lyme.id]: lyme,
  [screwworm.id]: screwworm,
  [tx_deer.id]: tx_deer,
  [tx_dove.id]: tx_dove,
  [tx_turkey.id]: tx_turkey,
  [wildfire.id]: wildfire,
};
