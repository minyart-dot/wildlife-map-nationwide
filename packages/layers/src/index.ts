// Layer registry. To add a layer: create src/<id>/config.ts and add it below
// (plus pipeline/layers/<id>.mjs, which writes the data). See README "Adding a new layer".
import type { LayerConfig } from "./types";
import drought from "./drought/config";
import feral_hogs from "./feral_hogs/config";
import screwworm from "./screwworm/config";
import wildfire from "./wildfire/config";

export type { LayerConfig } from "./types";

export const LAYERS: Record<string, LayerConfig> = {
  [drought.id]: drought,
  [feral_hogs.id]: feral_hogs,
  [screwworm.id]: screwworm,
  [wildfire.id]: wildfire,
};
