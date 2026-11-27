import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from "maplibre-gl";
import { BASEMAP_STYLES, BASEMAP_TIMEOUT_MS, BOUNDARIES_URL, BOUNDARIES_ATTRIBUTION } from "./config";
import type { LayerFile } from "./layers/contract";
import { dataLayers, pointLayers } from "./layers/paint";

export type ColorScheme = "light" | "dark";

/** Layer ids the rest of the app relies on. */
export const LAYER = {
  countyFill: "wm-county-fill",
  countyLine: "wm-county-line",
  stateLine: "wm-state-line",
  selected: "wm-county-selected",
  labels: "wm-county-labels",
} as const;

export const BOUNDARY_SOURCE = "wm-boundaries";

const PALETTE = {
  light: { bg: "#f2f1ed", fill: "rgba(80,90,100,0.04)", county: "#7d8791", state: "#2f3740", label: "#3a424b", halo: "#ffffff" },
  dark: { bg: "#1b1f24", fill: "rgba(200,210,220,0.04)", county: "#7b8794", state: "#d7dde3", label: "#e4e8ec", halo: "#11151a" },
};

/** Plain style used when the basemap can't be reached; county boundaries still work. */
function fallbackStyle(scheme: ColorScheme): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": PALETTE[scheme].bg } }],
  };
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/** Load the basemap style JSON, or a plain fallback if it fails. */
export async function loadBaseStyle(scheme: ColorScheme): Promise<{ style: StyleSpecification; basemapOk: boolean }> {
  try {
    const style = (await fetchJson(BASEMAP_STYLES[scheme], BASEMAP_TIMEOUT_MS)) as StyleSpecification;
    if (!style || style.version !== 8 || !Array.isArray(style.layers)) throw new Error("bad style");
    return { style, basemapOk: true };
  } catch (err) {
    console.warn("Basemap unavailable, using plain background:", err);
    return { style: fallbackStyle(scheme), basemapOk: false };
  }
}

/**
 * Return the base style with the active data layer and county/state boundaries inserted under the
 * basemap labels (so roads and town names stay readable on top of the colors).
 */
export function withBoundaries(
  base: StyleSpecification,
  scheme: ColorScheme,
  accent: string,
  selectedFips: string | null,
  data: LayerFile | null = null
): StyleSpecification {
  const d = dataLayers(data, scheme);
  const c = PALETTE[scheme];
  const firstSymbol = base.layers.findIndex((l) => l.type === "symbol");
  const insertAt = firstSymbol === -1 ? base.layers.length : firstSymbol;

  // Reuse the basemap's own font for county labels (it serves the glyphs). No glyphs → no labels.
  const sym = base.layers.find((l) => l.type === "symbol" && Array.isArray(l.layout?.["text-font"])) as
    | (LayerSpecification & { layout: { "text-font": string[] } })
    | undefined;
  const font = sym?.layout["text-font"];

  const fillAndLines: LayerSpecification[] = [
    {
      id: LAYER.countyFill,
      type: "fill",
      source: BOUNDARY_SOURCE,
      "source-layer": "counties",
      paint: { "fill-color": c.fill },
    },
    ...d.layers,
    {
      id: LAYER.countyLine,
      type: "line",
      source: BOUNDARY_SOURCE,
      "source-layer": "counties",
      paint: {
        "line-color": c.county,
        "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.2, 6, 0.6, 10, 1.2],
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 3, 0.5, 7, 0.9],
      },
    },
    {
      id: LAYER.stateLine,
      type: "line",
      source: BOUNDARY_SOURCE,
      "source-layer": "states",
      paint: {
        "line-color": c.state,
        "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.8, 7, 1.6, 10, 2.5],
      },
    },
    {
      id: LAYER.selected,
      type: "line",
      source: BOUNDARY_SOURCE,
      "source-layer": "counties",
      filter: selectedFilter(selectedFips),
      paint: { "line-color": accent, "line-width": ["interpolate", ["linear"], ["zoom"], 3, 2, 8, 3.5, 12, 5] },
    },
  ];

  const labels: LayerSpecification[] = font
    ? [
        {
          id: LAYER.labels,
          type: "symbol",
          source: BOUNDARY_SOURCE,
          "source-layer": "county_labels",
          minzoom: 6.5,
          layout: {
            "text-field": ["get", "name"],
            "text-font": font,
            "text-size": ["interpolate", ["linear"], ["zoom"], 6.5, 10, 10, 13],
            "text-transform": "uppercase",
            "text-letter-spacing": 0.08,
            "text-max-width": 8,
          },
          paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.5, "text-opacity": 0.8 },
        },
      ]
    : [];

  const layers = [...base.layers];
  layers.splice(insertAt, 0, ...fillAndLines);
  layers.push(...labels); // county labels on top so they aren't hidden by basemap fills
  layers.push(...pointLayers(data, scheme));

  return {
    ...base,
    sources: {
      ...base.sources,
      [BOUNDARY_SOURCE]: { type: "vector", url: BOUNDARIES_URL, attribution: BOUNDARIES_ATTRIBUTION, promoteId: "fips" },
      ...d.sources,
    },
    layers,
  };
}

export function selectedFilter(fips: string | null): ExpressionSpecification {
  return ["==", ["get", "fips"], fips ?? "__none__"];
}
