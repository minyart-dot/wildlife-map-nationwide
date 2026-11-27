// Layer registry. To add a layer: create src/<id>/config.ts and add it below
// (plus pipeline/layers/<id>.mjs, which writes the data). See README "Adding a new layer".
import type { LayerConfig } from "./types";
import feral_hogs from "./feral_hogs/config";

export type { LayerConfig } from "./types";

export const LAYERS: Record<string, LayerConfig> = {
  [feral_hogs.id]: feral_hogs,
};
