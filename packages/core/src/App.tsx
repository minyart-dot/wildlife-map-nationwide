import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { LAYERS, linksFor } from "@wildlife/layers";
import type { CountyProps, SiteConfig } from "./types";
import { MapView, type MapHandle } from "./MapView";
import { CountyPanel, type PanelPin } from "./CountyPanel";
import type { ColorScheme } from "./style";
import type { LayerFile, Manifest } from "./layers/contract";
import { loadLayer, loadManifest } from "./layers/data";
import { Legend } from "./layers/Legend";
import { LayerPicker } from "./layers/LayerPicker";
import { FindPanel } from "./find/FindPanel";
import { bboxOf, countyFromRow, loadGeoIndex } from "./find/geoData";
import type { SearchResult } from "./find/search";
import { loadPins, removePin, samePlace, savePin, updatePins, type SavedPin } from "./find/pins";
import { nextSnapshot, snapshotFor } from "./find/pinChanges";
import { buildUrl, readUrl, shareLink, writeUrl } from "./find/url";
import { SearchIcon, LocateIcon } from "./icons";

// "Changes since your last visit" for saved pins: its own small chunk, loaded only when needed.
const PinChangesNotice = lazy(() => import("./find/PinChangesNotice"));

function useColorScheme(): ColorScheme {
  const query = "(prefers-color-scheme: dark)";
  const [scheme, setScheme] = useState<ColorScheme>(() => (window.matchMedia?.(query).matches ? "dark" : "light"));
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const onChange = () => setScheme(mq.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return scheme;
}

/** Manifest + lazily loaded layer files. */
function useLayerData(ids: string[]) {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [manifestError, setManifestError] = useState(false);
  const [data, setData] = useState<Record<string, LayerFile>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    loadManifest().then(setManifest, () => setManifestError(true));
  }, []);

  const ensure = useCallback(
    (want: string[]) => {
      if (!manifest) return;
      for (const id of want) {
        if (!manifest.layers[id]) continue;
        loadLayer(manifest, id).then(
          (file) => {
            setData((d) => (d[id] === file ? d : { ...d, [id]: file }));
            setErrors(({ [id]: _drop, ...rest }) => rest);
          },
          (e: Error) => setErrors((x) => ({ ...x, [id]: e.message }))
        );
      }
    },
    [manifest]
  );

  return { manifest, manifestError, data, errors, ensure, ids };
}

/**
 * Mobile popovers (Find, Legend): move focus into the popover when it opens, so it comes next in
 * the focus order (it sits after the map in the DOM). When it closes and focus would otherwise be
 * lost (it was inside the popover, now hidden), return focus to the button that opened it.
 */
function usePopoverFocus(open: boolean, pop: RefObject<HTMLElement>, btn: RefObject<HTMLElement>) {
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) pop.current?.focus();
    else if (!open && wasOpen.current) {
      const a = document.activeElement;
      if (!a || a === document.body || pop.current?.contains(a)) btn.current?.focus();
    }
    wasOpen.current = open;
  }, [open, pop, btn]);
}

export function App({ site }: { site: SiteConfig }) {
  const scheme = useColorScheme();
  const mapRef = useRef<MapHandle>(null);
  const initialUrl = useMemo(() => readUrl(), []);
  const [county, setCounty] = useState<CountyProps | null>(null);
  const [pin, setPin] = useState<PanelPin | null>(null);
  const [basemapOk, setBasemapOk] = useState(true);
  const [legendOpen, setLegendOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [dropMode, setDropMode] = useState(false);
  const [locating, setLocating] = useState(false);
  const [findMsg, setFindMsg] = useState<string | null>(null);
  const [panelMsg, setPanelMsg] = useState<string | null>(null);
  const [pins, setPins] = useState<SavedPin[]>(() => loadPins());
  // Check saved pins for changes once per load, only if one has a county snapshot to compare.
  const [checkPins] = useState(() => pins.some((p) => p.fips && p.snap && Object.keys(p.snap).length > 0));
  const panelOpen = Boolean(county || pin);
  const pinRef = useRef(pin);
  pinRef.current = pin;
  const findBtnRef = useRef<HTMLButtonElement>(null);
  const legendBtnRef = useRef<HTMLButtonElement>(null);
  const findPopRef = useRef<HTMLDivElement>(null);
  const legendPopRef = useRef<HTMLDivElement>(null);
  const panelHadFocus = useRef(false);

  const close = useCallback(() => {
    // Closing removes the panel; if focus was inside it, hand it back to the map (not <body>).
    panelHadFocus.current = Boolean(document.activeElement?.closest(".wm-panel"));
    setCounty(null);
    setPin(null);
    setPanelMsg(null);
  }, []);
  useEffect(() => {
    if (!panelOpen && panelHadFocus.current) {
      panelHadFocus.current = false;
      mapRef.current?.focus();
    }
  }, [panelOpen]);

  // Layers this site shows that also exist in the registry.
  const layerIds = useMemo(() => site.layers.filter((id) => id in LAYERS), [site.layers]);
  const links = useMemo(() => linksFor(site.links), [site.links]);
  const { manifest, manifestError, data, errors, ensure } = useLayerData(layerIds);

  const published = useMemo(() => layerIds.filter((id) => manifest?.layers[id]), [layerIds, manifest]);
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    if (!manifest || activeId) return;
    const fromUrl = initialUrl.layer && published.includes(initialUrl.layer) ? initialUrl.layer : null;
    const def = fromUrl ?? (site.defaultLayer && published.includes(site.defaultLayer) ? site.defaultLayer : published[0]);
    if (def) setActiveId(def);
  }, [manifest, published, site.defaultLayer, activeId, initialUrl.layer]);

  // Load the active layer now; load every layer once a county is tapped (the panel lists them all).
  useEffect(() => {
    if (activeId) ensure([activeId]);
  }, [activeId, ensure]);
  useEffect(() => {
    if (county) ensure(layerIds);
  }, [county, layerIds, ensure]);

  const accent = scheme === "dark" ? site.theme.primaryDark ?? site.theme.primary : site.theme.primary;
  useEffect(() => {
    document.documentElement.style.setProperty("--wm-primary", site.theme.primary);
    document.documentElement.style.setProperty("--wm-accent", accent);
    document.title = site.name;
  }, [site, accent]);

  // ---------- selection helpers ----------
  const selectCounty = useCallback((c: CountyProps | null) => {
    setPin(null);
    setCounty(c);
    setPanelMsg(null);
  }, []);

  /** Put a pin at a point, move there, and find its county in the browser. */
  const placePin = useCallback(async (lon: number, lat: number, label?: string, knownCounty?: CountyProps | null) => {
    setDropMode(false);
    setPanelMsg(null);
    setPin({ lat, lon, label });
    setCounty(knownCounty ?? null);
    mapRef.current?.flyTo(lon, lat, 9);
    if (knownCounty) return;
    const c = (await mapRef.current?.countyAt(lon, lat)) ?? null;
    // Ignore the answer if the user has already moved the pin somewhere else.
    if (pinRef.current && samePlace(pinRef.current, { lat, lon })) setCounty(c);
  }, []);

  const countyByFips = useCallback(async (fips: string | null | undefined) => {
    if (!fips) return null;
    const idx = await loadGeoIndex();
    const row = idx.byFips.get(fips);
    return row ? countyFromRow(row, idx) : null;
  }, []);

  const goCounty = useCallback(
    async (fips: string) => {
      const idx = await loadGeoIndex();
      const row = idx.byFips.get(fips);
      if (!row) return;
      mapRef.current?.fitBounds(bboxOf(row));
      selectCounty(countyFromRow(row, idx));
    },
    [selectCounty]
  );

  const onResult = useCallback(
    async (r: SearchResult) => {
      setFindOpen(false);
      setFindMsg(null);
      if (r.kind === "state" && r.bbox) {
        mapRef.current?.fitBounds(r.bbox);
        return;
      }
      if (r.kind === "county" && r.fips) return goCounty(r.fips);
      if (r.lat !== undefined && r.lon !== undefined) placePin(r.lon, r.lat, r.label, await countyByFips(r.fips));
    },
    [goCounty, placePin, countyByFips]
  );

  const onState = useCallback(async (st: string) => {
    const idx = await loadGeoIndex();
    const row = idx.states.find((s) => s[0] === st);
    if (row) mapRef.current?.fitBounds(bboxOf(row));
  }, []);

  const onLocate = useCallback(() => {
    setFindMsg(null);
    if (!("geolocation" in navigator)) {
      setFindMsg("This browser can't share your location.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setFindOpen(false);
        placePin(pos.coords.longitude, pos.coords.latitude, "Your location");
      },
      (err) => {
        setLocating(false);
        setFindOpen(true); // the message lives in Find; open it on phones (map button)
        setFindMsg(
          err.code === err.PERMISSION_DENIED
            ? "Location is turned off for this site. Allow it in your browser settings, or search instead."
            : "Couldn't get your location. Try again, or search instead."
        );
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
    );
  }, [placePin]);

  const onDropPin = useCallback(
    (lon: number, lat: number) => {
      setFindOpen(false);
      placePin(lon, lat);
    },
    [placePin]
  );

  const pinSaved = Boolean(pin && pins.some((p) => samePlace(p, pin)));
  const onSavePin = useCallback(() => {
    if (!pin) return;
    const label = pin.label && pin.label !== "Your location" ? pin.label : county ? `Pin in ${county.full}, ${county.st}` : "Dropped pin";
    // Remember the county's status on each loaded layer, for "changes since your last visit".
    const extra = county ? { fips: county.fips, county: `${county.full}, ${county.st}`, snap: snapshotFor(county.fips, layerIds, data) } : {};
    const next = savePin(pin.lat, pin.lon, label, extra);
    if (next) {
      setPins(next);
      setPanelMsg("Saved on this device.");
    } else setPanelMsg("This browser won't let the site save pins (private mode or blocked storage).");
  }, [pin, county, layerIds, data]);

  // A saved pin that is open with its county known: record the county (pins saved before this
  // existed) and fill in layers its snapshot lacks, silently. Changes are only announced by the
  // notice, which keeps them until the user dismisses it.
  useEffect(() => {
    if (!pin || !county) return;
    const saved = pins.find((p) => samePlace(p, pin));
    if (!saved || (saved.fips && saved.fips !== county.fips)) return;
    const snap = nextSnapshot(saved.snap, county.fips, layerIds, data, false);
    if (!snap && saved.fips) return;
    const next = updatePins({ [saved.id]: { fips: county.fips, county: `${county.full}, ${county.st}`, snap: snap ?? saved.snap } });
    if (next) setPins(next);
  }, [pin, county, pins, layerIds, data]);

  const urlState = useMemo(
    () => ({ layer: activeId ?? undefined, lat: pin?.lat, lon: pin?.lon, label: pin?.label === "Your location" ? undefined : pin?.label, county: county?.fips }),
    [activeId, pin, county]
  );
  const onShare = useCallback(async () => {
    const result = await shareLink(buildUrl(urlState), `${pin?.label ?? county?.full ?? "Map"} · ${site.name}`);
    setPanelMsg(result === "copied" ? "Link copied." : null);
  }, [urlState, pin, county, site.name]);

  // Keep the address bar shareable as the user moves around (no reloads, no history spam).
  const urlReady = useRef(false);
  useEffect(() => {
    if (urlReady.current) writeUrl(urlState);
  }, [urlState]);

  // Open a shared link: pin or county from the URL.
  useEffect(() => {
    (async () => {
      const u = initialUrl;
      if (u.lat !== undefined && u.lon !== undefined) await placePin(u.lon, u.lat, u.label);
      else if (u.county) await goCounty(u.county);
      urlReady.current = true;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  usePopoverFocus(findOpen, findPopRef, findBtnRef);
  usePopoverFocus(legendOpen, legendPopRef, legendBtnRef);

  // Escape closes the innermost thing first: an open popover, then drop-pin mode. Capture phase
  // so the details panel's own Escape handler doesn't also close the panel underneath.
  useEffect(() => {
    if (!findOpen && !legendOpen && !dropMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault(); // keep the search text (a search input clears itself on Escape)
      if (findOpen || legendOpen) {
        const btn = findOpen ? findBtnRef.current : legendBtnRef.current;
        setFindOpen(false);
        setLegendOpen(false);
        btn?.focus();
      } else setDropMode(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [findOpen, legendOpen, dropMode]);

  const active = activeId ? data[activeId] ?? null : null;
  const legend = active ? <Legend layer={active} config={LAYERS[active.id]} scheme={scheme} feedHref={`feeds/${active.id}.xml`} /> : null;
  const picker = (variant: "select" | "list") =>
    manifest && published.length > 0 ? (
      <LayerPicker ids={published} manifest={manifest} activeId={activeId} onChange={setActiveId} variant={variant} />
    ) : null;
  const find = (
    <FindPanel
      onResult={onResult}
      onState={onState}
      onCounty={(f) => {
        setFindOpen(false);
        goCounty(f);
      }}
      onLocate={onLocate}
      locating={locating}
      dropMode={dropMode}
      onToggleDrop={() => {
        setDropMode((d) => !d);
        setFindOpen(false);
      }}
      pins={pins}
      onGoPin={(p) => {
        setFindOpen(false);
        placePin(p.lon, p.lat, p.label);
      }}
      onRemovePin={(id) => setPins(removePin(id))}
      message={findMsg}
    />
  );

  return (
    <div className="wm-app">
      <header className="wm-topbar">
        {site.theme.logo && <img className="wm-logo" src={site.theme.logo} alt="" width={28} height={28} />}
        <h1>{site.name}</h1>
      </header>
      <div className="wm-mobilebar">
        <button
          ref={findBtnRef}
          className="wm-textbtn wm-btn-icon"
          aria-expanded={findOpen}
          aria-controls="wm-find-pop"
          onClick={() => {
            setFindOpen((o) => !o);
            setLegendOpen(false);
          }}
        >
          <SearchIcon /> Find
        </button>
        {picker("select")}
        {legend && (
          <button
            ref={legendBtnRef}
            className="wm-textbtn"
            aria-expanded={legendOpen}
            aria-controls="wm-legend-pop"
            onClick={() => {
              setLegendOpen((o) => !o);
              setFindOpen(false);
            }}
          >
            {legendOpen ? "Hide legend" : "Legend"}
          </button>
        )}
      </div>
      <div className="wm-body">
        <aside className="wm-sidebar" aria-label="Find a place, layers and legend">
          <div className="wm-sidebar-find">{find}</div>
          {picker("list")}
          {legend}
          {manifestError && <p className="wm-stale">Layer list couldn't load. Boundaries still work.</p>}
        </aside>
        <main className="wm-main">
          <MapView
            ref={mapRef}
            center={site.defaultView.center}
            zoom={site.defaultView.zoom}
            bounds={site.defaultView.bounds}
            scheme={scheme}
            accent={accent}
            selectedFips={county?.fips ?? null}
            data={active}
            onSelectCounty={selectCounty}
            onBasemapStatus={setBasemapOk}
            pin={pin}
            dropMode={dropMode}
            onDropPin={onDropPin}
          />
          <button
            type="button"
            className="wm-locate-btn"
            onClick={onLocate}
            disabled={locating}
            aria-label={locating ? "Finding your location" : "Show my location"}
            title="Show my location"
          >
            <LocateIcon />
          </button>
          {/* Stays mounted while hidden so the chosen state and search text survive closing it. */}
          <div id="wm-find-pop" ref={findPopRef} tabIndex={-1} className="wm-legend-pop wm-find-pop" hidden={!findOpen}>
            {find}
          </div>
          {legend && (
            <div id="wm-legend-pop" ref={legendPopRef} tabIndex={-1} className="wm-legend-pop" hidden={!legendOpen}>
              {legendOpen && legend}
            </div>
          )}
          {checkPins && manifest && (
            <Suspense fallback={null}>
              <PinChangesNotice
                manifest={manifest}
                layerIds={layerIds}
                onPinsChange={setPins}
                onOpenPin={(p) => {
                  setFindOpen(false);
                  setLegendOpen(false);
                  placePin(p.lon, p.lat, p.label);
                }}
              />
            </Suspense>
          )}
          {!basemapOk && (
            <div className="wm-banner" role="status">
              Street map couldn't load. County boundaries still work.
            </div>
          )}
          {dropMode && (
            <div className="wm-hint wm-hint-drop" role="status">
              Tap the map to drop a pin ·{" "}
              <button type="button" className="wm-linkbtn" onClick={() => setDropMode(false)}>
                Cancel
              </button>
            </div>
          )}
          {!panelOpen && !dropMode && <div className="wm-hint">Tap a county for details</div>}
          {/* Tells screen readers the details panel opened (focus stays where the user is). */}
          <p className="wm-visually-hidden" aria-live="polite">
            {panelOpen ? `Showing details for ${[pin && (pin.label || "dropped pin"), county && `${county.full}, ${county.state}`].filter(Boolean).join(", ")}` : ""}
          </p>
          {panelOpen && (
            <CountyPanel
              county={county}
              pin={pin}
              pinSaved={pinSaved}
              onSavePin={onSavePin}
              onClearPin={() => {
                setPin(null);
                setPanelMsg(null);
              }}
              onShare={onShare}
              message={panelMsg}
              layerIds={layerIds}
              manifest={manifest}
              layerData={data}
              layerErrors={errors}
              activeId={activeId}
              scheme={scheme}
              links={links}
              showLicenses={site.licenses !== false}
              onClose={close}
            />
          )}
        </main>
      </div>
      <footer className="wm-footer">
        <span>{site.disclaimer}</span>
      </footer>
    </div>
  );
}
