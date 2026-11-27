// Turn a LayerFile into MapLibre layers. Generic: reads only `categories` and `counties`.
import type { ExpressionSpecification, LayerSpecification, SourceSpecification, Map as MlMap } from "maplibre-gl";
import type { LayerFile } from "./contract";

export type Scheme = "light" | "dark";

export const DATA_LAYER = {
  fill: "wm-data-fill",
  catHatch: "wm-data-cat-hatch",
  regional: "wm-data-regional",
  state: "wm-data-state",
  points: "wm-data-points",
} as const;
export const POINT_SOURCE = "wm-data-points";

export const NEUTRAL = { light: "#c3c9cf", dark: "#59626c" };

/** Resolve a category color ("neutral" → theme gray). */
export function categoryColor(color: string, scheme: Scheme): string {
  return color === "neutral" ? NEUTRAL[scheme] : color;
}

const NONE = "rgba(0,0,0,0)";

function fipsBy<T extends string>(layer: LayerFile, key: (r: LayerFile["counties"][string]) => T | undefined) {
  const groups = new Map<T, string[]>();
  for (const [fips, r] of Object.entries(layer.counties)) {
    const k = key(r);
    if (k === undefined) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(fips);
  }
  return groups;
}

const inList = (fips: string[]): ExpressionSpecification => ["in", ["get", "fips"], ["literal", fips]];

/** Pattern image ids include the scheme so dark mode gets light-colored lines. */
export const patternId = (kind: "hatch" | "cross" | "dots", scheme: Scheme) => `wm-pat-${kind}-${scheme}`;

export function dataLayers(layer: LayerFile | null, scheme: Scheme): { layers: LayerSpecification[]; sources: Record<string, SourceSpecification> } {
  if (!layer) return { layers: [], sources: {} };
  const byCode = fipsBy(layer, (r) => r.code);
  const byConf = fipsBy(layer, (r) => r.confidence);

  const colorMatch: unknown[] = ["match", ["get", "fips"]];
  for (const c of layer.categories) {
    const list = byCode.get(c.code);
    if (list?.length) colorMatch.push(list, categoryColor(c.color, scheme));
  }
  colorMatch.push(NONE);
  const fillColor = (colorMatch.length > 3 ? colorMatch : NONE) as ExpressionSpecification;

  // Lighter tint for statewide (least specific) statuses, on top of the dot pattern.
  const stateList = byConf.get("state") ?? [];
  const fillOpacity: ExpressionSpecification | number = stateList.length
    ? ["case", inList(stateList), 0.4, 0.72]
    : 0.72;

  const hatchCats = layer.categories.filter((c) => c.pattern === "hatch").flatMap((c) => byCode.get(c.code) ?? []);
  const regionalList = byConf.get("regional") ?? [];

  const src = { source: "wm-boundaries", "source-layer": "counties" } as const;
  const layers: LayerSpecification[] = [
    { id: DATA_LAYER.fill, type: "fill", ...src, paint: { "fill-color": fillColor, "fill-opacity": fillOpacity } },
  ];
  if (hatchCats.length)
    layers.push({ id: DATA_LAYER.catHatch, type: "fill", ...src, filter: inList(hatchCats), paint: { "fill-pattern": patternId("cross", scheme) } });
  if (regionalList.length)
    layers.push({ id: DATA_LAYER.regional, type: "fill", ...src, filter: inList(regionalList), paint: { "fill-pattern": patternId("hatch", scheme) } });
  if (stateList.length)
    layers.push({ id: DATA_LAYER.state, type: "fill", ...src, filter: inList(stateList), paint: { "fill-pattern": patternId("dots", scheme) } });

  const sources: Record<string, SourceSpecification> = {};
  if (layer.points?.length) {
    sources[POINT_SOURCE] = {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: layer.points.map((p, i) => ({
          type: "Feature",
          id: i,
          geometry: { type: "Point", coordinates: [p.lon, p.lat] },
          properties: { i, label: p.label, confirmed: p.confirmed },
        })),
      },
    };
  }
  return { layers, sources };
}

/** Point circles go above everything else. Confirmed = filled, unconfirmed = hollow (not color alone). */
export function pointLayers(layer: LayerFile | null, scheme: Scheme): LayerSpecification[] {
  if (!layer?.points?.length) return [];
  const ink = scheme === "dark" ? "#ffffff" : "#1b1f24";
  return [
    {
      id: DATA_LAYER.points,
      type: "circle",
      source: POINT_SOURCE,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 4, 10, 8],
        "circle-color": ["case", ["get", "confirmed"], ink, "rgba(0,0,0,0)"],
        "circle-stroke-color": ink,
        "circle-stroke-width": 2,
      },
    },
  ];
}

/** Draw pattern images on demand (MapLibre asks via the styleimagemissing event). */
export function addPatternImage(map: MlMap, id: string): boolean {
  const m = /^wm-pat-(hatch|cross|dots)-(light|dark)$/.exec(id);
  if (!m) return false;
  const [, kind, scheme] = m;
  const size = 8;
  const px = new Uint8ClampedArray(size * size * 4);
  const rgba = scheme === "dark" ? [255, 255, 255, 150] : [20, 24, 28, 140];
  const set = (x: number, y: number) => {
    const o = (y * size + x) * 4;
    px.set(rgba, o);
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (kind === "hatch" && (x + y) % size === 0) set(x, y); // "/" lines
      if (kind === "cross" && ((x + y) % size === 0 || (x - y + size) % size === 0)) set(x, y);
      if (kind === "dots" && x % 4 === 1 && y % 4 === 1) set(x, y);
    }
  if (!map.hasImage(id)) map.addImage(id, { width: size, height: size, data: px }, { pixelRatio: 1 });
  return true;
}
