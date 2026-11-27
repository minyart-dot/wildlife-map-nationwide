/**
 * Small per-layer config. Everything else (title, legend, colors, counties, sources) comes from
 * the layer's JSON file in /data, so most layers need nothing more than an id here.
 */
export interface LayerConfig {
  /** Must match the JSON file's "id" and the pipeline script name (pipeline/layers/<id>.mjs). */
  id: string;
  /** How the layer draws. "fill" colors counties (and draws its points, if any). */
  kind: "fill";
  /**
   * Extra line under the legend, e.g. "Range estimates, not sightings." Use it for the
   * labeling rules in CLAUDE.md section 2.
   */
  legendNote?: string;
}
