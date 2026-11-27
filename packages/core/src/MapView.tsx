import { useEffect, useRef } from "react";
import maplibregl, { type Map as MlMap, type MapGeoJSONFeature, type StyleSpecification } from "maplibre-gl";
import { Protocol } from "pmtiles";
import "maplibre-gl/dist/maplibre-gl.css";
import type { CountyProps } from "./types";
import type { LayerFile } from "./layers/contract";
import { formatDate } from "./layers/contract";
import { addPatternImage, DATA_LAYER } from "./layers/paint";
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
  /** The active fill layer's data (null = boundaries only). */
  data: LayerFile | null;
  onSelectCounty: (county: CountyProps | null) => void;
  onBasemapStatus?: (ok: boolean) => void;
}

function toCounty(f: MapGeoJSONFeature | undefined): CountyProps | null {
  const p = f?.properties as Partial<CountyProps> | undefined;
  if (!p?.fips) return null;
  return { fips: String(p.fips), name: String(p.name ?? ""), full: String(p.full ?? p.name ?? ""), st: String(p.st ?? ""), state: String(p.state ?? "") };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function MapView({ center, zoom, bounds, scheme, accent, selectedFips, data, onSelectCounty, onBasemapStatus }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const baseRef = useRef<StyleSpecification | null>(null);
  // Keep latest values reachable from map event handlers without re-binding them.
  const latest = useRef({ onSelectCounty, onBasemapStatus, selectedFips, accent, data, scheme });
  latest.current = { onSelectCounty, onBasemapStatus, selectedFips, accent, data, scheme };

  const compose = () => {
    const l = latest.current;
    return withBoundaries(baseRef.current!, l.scheme, l.accent, l.selectedFips, l.data);
  };

  // Create the map once.
  useEffect(() => {
    ensureProtocol();
    let cancelled = false;
    let map: MlMap | null = null;

    loadBaseStyle(scheme).then(({ style, basemapOk }) => {
      if (cancelled || !container.current) return;
      latest.current.onBasemapStatus?.(basemapOk);
      baseRef.current = style;
      map = new maplibregl.Map({
        container: container.current,
        style: compose(),
        center,
        zoom,
        ...(bounds ? { bounds, fitBoundsOptions: { padding: 16 } } : {}),
        minZoom: 2,
        maxZoom: 16,
        // Loose pan limit: tight southern bounds push the U.S. off-center on tall phone screens.
        maxBounds: [[-230, -45], [-10, 84]],
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
      map.addControl(new maplibregl.ScaleControl({ unit: "imperial" }), "bottom-left");
      map.on("styleimagemissing", (e) => addPatternImage(map!, e.id));

      const selectAt = (point: maplibregl.PointLike) => {
        const feats = map!.queryRenderedFeatures(point, { layers: [LAYER.countyFill] });
        latest.current.onSelectCounty(toCounty(feats[0]));
      };

      map.on("click", (e) => {
        // Tapping a sighting point shows its label; the point is always labeled approximate.
        if (map!.getLayer(DATA_LAYER.points)) {
          const pts = map!.queryRenderedFeatures(
            [
              [e.point.x - 8, e.point.y - 8],
              [e.point.x + 8, e.point.y + 8],
            ],
            { layers: [DATA_LAYER.points] }
          );
          const p = latest.current.data?.points?.[Number(pts[0]?.properties?.i)];
          if (p) {
            const src = latest.current.data?.sources[p.source];
            new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
              .setLngLat([p.lon, p.lat])
              .setHTML(
                `<strong>${escapeHtml(p.label)}</strong><br>${escapeHtml(formatDate(p.date))} · ${p.confirmed ? "Confirmed" : "Unconfirmed"}<br>` +
                  `<em>Approximate location from a news report.</em>` +
                  (src ? `<br><a href="${escapeHtml(src.url)}" target="_blank" rel="noopener">${escapeHtml(src.title)}</a>` : "")
              )
              .addTo(map!);
            return;
          }
        }
        selectAt(e.point);
      });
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

  // Light/dark: load the other basemap, keep the current view and layers.
  const firstScheme = useRef(scheme);
  useEffect(() => {
    if (scheme === firstScheme.current) return;
    firstScheme.current = scheme;
    let cancelled = false;
    loadBaseStyle(scheme).then(({ style, basemapOk }) => {
      const map = mapRef.current;
      if (cancelled || !map) return;
      latest.current.onBasemapStatus?.(basemapOk);
      baseRef.current = style;
      map.setStyle(compose(), { diff: false });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheme]);

  // Active data layer changed: MapLibre diffs the style and only updates what changed.
  useEffect(() => {
    const map = mapRef.current;
    if (map && baseRef.current) map.setStyle(compose());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Update the selection outline.
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer(LAYER.selected)) map.setFilter(LAYER.selected, selectedFilter(selectedFips));
  }, [selectedFips]);

  return <div ref={container} className="wm-map" />;
}
