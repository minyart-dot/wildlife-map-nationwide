import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import maplibregl, { type Map as MlMap, type MapGeoJSONFeature, type Marker, type StyleSpecification } from "maplibre-gl";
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
  /** Where to draw the pin marker (null = none). */
  pin: { lat: number; lon: number } | null;
  /** When true, the next tap drops a pin instead of selecting a county. */
  dropMode: boolean;
  /** Called for a tap in drop mode, a press-and-hold (phones) or a right-click (desktop). */
  onDropPin: (lon: number, lat: number) => void;
}

/** Imperative map commands used by search, dropdowns, pins and shared links. */
export interface MapHandle {
  flyTo(lon: number, lat: number, minZoom?: number): void;
  fitBounds(bbox: [number, number, number, number]): void;
  /** County under a point (point-in-polygon on the boundary tiles, in the browser). */
  countyAt(lon: number, lat: number): Promise<CountyProps | null>;
  /** Move keyboard focus to the map (e.g. after the details panel closes). */
  focus(): void;
}

function toCounty(f: MapGeoJSONFeature | undefined): CountyProps | null {
  const p = f?.properties as Partial<CountyProps> | undefined;
  if (!p?.fips) return null;
  return { fips: String(p.fips), name: String(p.name ?? ""), full: String(p.full ?? p.name ?? ""), st: String(p.st ?? ""), state: String(p.state ?? "") };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const PIN_SVG =
  '<svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 43s14-14.3 14-26A14 14 0 0 0 3 17c0 11.7 14 26 14 26z" fill="var(--wm-accent)" stroke="#fff" stroke-width="2.5"/><circle cx="17" cy="17" r="5.5" fill="#fff"/></svg>';

export const MapView = forwardRef<MapHandle, MapViewProps>(function MapView(
  { center, zoom, bounds, scheme, accent, selectedFips, data, onSelectCounty, onBasemapStatus, pin, dropMode, onDropPin },
  ref
) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const baseRef = useRef<StyleSpecification | null>(null);
  // Keep latest values reachable from map event handlers without re-binding them.
  const latest = useRef({ onSelectCounty, onBasemapStatus, selectedFips, accent, data, scheme, dropMode, onDropPin });
  latest.current = { onSelectCounty, onBasemapStatus, selectedFips, accent, data, scheme, dropMode, onDropPin };
  const markerRef = useRef<Marker | null>(null);
  // Resolves once the map exists, so commands issued during startup (shared links) wait for it.
  const ready = useRef<{ promise: Promise<MlMap>; resolve: (m: MlMap) => void } | null>(null);
  if (!ready.current) {
    let resolve!: (m: MlMap) => void;
    ready.current = { promise: new Promise<MlMap>((r) => (resolve = r)), resolve };
  }

  // Space taken by the details panel: a bottom sheet (~55% height) on phones, a 372px side panel on desktop.
  // Targets are framed in the part of the map the panel doesn't cover.
  const panelSpace = (m: MlMap) => {
    const c = m.getContainer();
    return c.clientWidth < 768 ? { right: 0, bottom: Math.round(c.clientHeight * 0.55) } : { right: 372, bottom: 0 };
  };

  useImperativeHandle(ref, () => ({
    flyTo(lon, lat, minZoom = 9) {
      ready.current!.promise.then((m) => {
        const sp = panelSpace(m);
        m.flyTo({ center: [lon, lat], zoom: Math.max(m.getZoom(), minZoom), offset: [-sp.right / 2, -sp.bottom / 2], essential: true });
      });
    },
    fitBounds(b) {
      ready.current!.promise.then((m) => {
        const sp = panelSpace(m);
        m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 40, left: 40, right: 40 + sp.right, bottom: 40 + sp.bottom }, maxZoom: 11, essential: true });
      });
    },
    focus() {
      ready.current!.promise.then((m) => m.getCanvas().focus());
    },
    async countyAt(lon, lat) {
      const m = await ready.current!.promise;
      const query = () => toCounty(m.queryRenderedFeatures(m.project([lon, lat]), { layers: [LAYER.countyFill] })[0]);
      const onScreen = () => {
        const p = m.project([lon, lat]);
        const c = m.getContainer();
        return p.x >= 0 && p.y >= 0 && p.x <= c.clientWidth && p.y <= c.clientHeight;
      };
      const idle = () => new Promise<void>((r) => m.once("idle", () => r()));
      // Let any flight in progress finish first (jumping now would cancel it).
      if (m.isMoving()) await idle();
      if (!onScreen()) m.jumpTo({ center: [lon, lat] });
      if (!m.isMoving() && m.loaded()) {
        const hit = query();
        if (hit) return hit;
      }
      // Wait for the camera to settle and tiles to load, then look again.
      await idle();
      if (!onScreen()) {
        m.jumpTo({ center: [lon, lat] });
        await idle();
      }
      return query();
    },
  }));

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

      // Drop a pin: right-click on desktop, press-and-hold on phones.
      let suppressClickUntil = 0;
      map.on("contextmenu", (e) => {
        e.preventDefault();
        latest.current.onDropPin(e.lngLat.lng, e.lngLat.lat);
      });
      let hold: ReturnType<typeof setTimeout> | undefined;
      let holdStart: { x: number; y: number } | null = null;
      const cancelHold = () => {
        clearTimeout(hold);
        holdStart = null;
      };
      map.on("touchstart", (e) => {
        cancelHold();
        if (e.points.length !== 1) return;
        holdStart = { x: e.point.x, y: e.point.y };
        const ll = e.lngLat;
        hold = setTimeout(() => {
          holdStart = null;
          suppressClickUntil = Date.now() + 700;
          navigator.vibrate?.(15);
          latest.current.onDropPin(ll.lng, ll.lat);
        }, 550);
      });
      map.on("touchmove", (e) => {
        if (holdStart && (Math.abs(e.point.x - holdStart.x) > 8 || Math.abs(e.point.y - holdStart.y) > 8 || e.points.length !== 1)) cancelHold();
      });
      map.on("touchend", cancelHold);
      map.on("touchcancel", cancelHold);
      map.on("movestart", (e) => {
        if ((e as { originalEvent?: Event }).originalEvent) cancelHold();
      });

      map.on("click", (e) => {
        if (Date.now() < suppressClickUntil) return;
        if (latest.current.dropMode) {
          latest.current.onDropPin(e.lngLat.lng, e.lngLat.lat);
          return;
        }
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
      map.on("mousemove", LAYER.countyFill, () => (map!.getCanvas().style.cursor = latest.current.dropMode ? "crosshair" : "pointer"));
      map.on("mouseleave", LAYER.countyFill, () => (map!.getCanvas().style.cursor = latest.current.dropMode ? "crosshair" : ""));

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
      ready.current!.resolve(map);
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

  // Pin marker (a DOM element with an inline SVG; no icon fonts).
  useEffect(() => {
    let cancelled = false;
    ready.current!.promise.then((m) => {
      if (cancelled) return;
      markerRef.current?.remove();
      markerRef.current = null;
      if (!pin) return;
      const el = document.createElement("div");
      el.className = "wm-pin";
      el.innerHTML = PIN_SVG;
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", `Pin at ${pin.lat.toFixed(5)}, ${pin.lon.toFixed(5)}`);
      markerRef.current = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([pin.lon, pin.lat]).addTo(m);
    });
    return () => {
      cancelled = true;
    };
  }, [pin]);

  useEffect(() => {
    const c = mapRef.current?.getCanvas();
    if (c) c.style.cursor = dropMode ? "crosshair" : "";
  }, [dropMode]);

  return <div ref={container} className={`wm-map${dropMode ? " wm-map-drop" : ""}`} />;
});
