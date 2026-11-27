import { useEffect, useRef } from "react";
import maplibregl, { type Map as MlMap, type MapGeoJSONFeature } from "maplibre-gl";
import { Protocol } from "pmtiles";
import "maplibre-gl/dist/maplibre-gl.css";
import type { CountyProps } from "./types";
import { LAYER, loadBaseStyle, selectedFilter, withBoundaries, type ColorScheme } from "./style";

// Register the PMTiles protocol once: tiles are read straight from a static file with range requests.
let protocolAdded = false;
function ensureProtocol() {
  if (protocolAdded) return;
  maplibregl.addProtocol("pmtiles", new Protocol().tile);
  protocolAdded = true;
}

export interface MapViewProps {
  center: [number, number];
  zoom: number;
  bounds?: [number, number, number, number];
  scheme: ColorScheme;
  accent: string;
  selectedFips: string | null;
  onSelectCounty: (county: CountyProps | null) => void;
  onBasemapStatus?: (ok: boolean) => void;
}

function toCounty(f: MapGeoJSONFeature | undefined): CountyProps | null {
  const p = f?.properties as Partial<CountyProps> | undefined;
  if (!p?.fips) return null;
  return { fips: String(p.fips), name: String(p.name ?? ""), full: String(p.full ?? p.name ?? ""), st: String(p.st ?? ""), state: String(p.state ?? "") };
}

export function MapView({ center, zoom, bounds, scheme, accent, selectedFips, onSelectCounty, onBasemapStatus }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  // Keep latest values reachable from map event handlers without re-binding them.
  const latest = useRef({ onSelectCounty, onBasemapStatus, selectedFips, accent });
  latest.current = { onSelectCounty, onBasemapStatus, selectedFips, accent };

  // Create the map once.
  useEffect(() => {
    ensureProtocol();
    let cancelled = false;
    let map: MlMap | null = null;

    loadBaseStyle(scheme).then(({ style, basemapOk }) => {
      if (cancelled || !container.current) return;
      latest.current.onBasemapStatus?.(basemapOk);
      map = new maplibregl.Map({
        container: container.current,
        style: withBoundaries(style, scheme, latest.current.accent, latest.current.selectedFips),
        center,
        zoom,
        ...(bounds ? { bounds, fitBoundsOptions: { padding: 16 } } : {}),
        minZoom: 2,
        maxZoom: 16,
        maxBounds: [[-200, 5], [-40, 75]],
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
        cooperativeGestures: false,
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
      map.addControl(new maplibregl.ScaleControl({ unit: "imperial" }), "bottom-left");

      const selectAt = (point: maplibregl.PointLike) => {
        const feats = map!.queryRenderedFeatures(point, { layers: [LAYER.countyFill] });
        latest.current.onSelectCounty(toCounty(feats[0]));
      };
      map.on("click", (e) => selectAt(e.point));
      map.on("mousemove", LAYER.countyFill, () => (map!.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", LAYER.countyFill, () => (map!.getCanvas().style.cursor = ""));

      // Keyboard: arrow keys / +/- pan and zoom (built in). Enter selects the county at the map center.
      const canvas = map.getCanvas();
      canvas.setAttribute("aria-label", "Map of U.S. counties. Use arrow keys to pan, plus and minus to zoom, Enter to select the county at the center.");
      canvas.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          const c = map!.getContainer();
          selectAt([c.clientWidth / 2, c.clientHeight / 2]);
        }
      });

      mapRef.current = map;
    });

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap when light/dark changes, keeping the current view.
  const firstScheme = useRef(scheme);
  useEffect(() => {
    if (scheme === firstScheme.current && !mapRef.current) return;
    firstScheme.current = scheme;
    let cancelled = false;
    loadBaseStyle(scheme).then(({ style, basemapOk }) => {
      const map = mapRef.current;
      if (cancelled || !map) return;
      latest.current.onBasemapStatus?.(basemapOk);
      map.setStyle(withBoundaries(style, scheme, latest.current.accent, latest.current.selectedFips), { diff: false });
    });
    return () => {
      cancelled = true;
    };
  }, [scheme]);

  // Update the selection outline.
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer(LAYER.selected)) map.setFilter(LAYER.selected, selectedFilter(selectedFips));
  }, [selectedFips]);

  return <div ref={container} className="wm-map" />;
}
