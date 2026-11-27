import { useCallback, useEffect, useMemo, useState } from "react";
import { LAYERS } from "@wildlife/layers";
import type { CountyProps, SiteConfig } from "./types";
import { MapView } from "./MapView";
import { CountyPanel } from "./CountyPanel";
import type { ColorScheme } from "./style";
import type { LayerFile, Manifest } from "./layers/contract";
import { loadLayer, loadManifest } from "./layers/data";
import { Legend } from "./layers/Legend";
import { LayerPicker } from "./layers/LayerPicker";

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

export function App({ site }: { site: SiteConfig }) {
  const scheme = useColorScheme();
  const [county, setCounty] = useState<CountyProps | null>(null);
  const [basemapOk, setBasemapOk] = useState(true);
  const [legendOpen, setLegendOpen] = useState(false);
  const close = useCallback(() => setCounty(null), []);

  // Layers this site shows that also exist in the registry.
  const layerIds = useMemo(() => site.layers.filter((id) => id in LAYERS), [site.layers]);
  const { manifest, manifestError, data, errors, ensure } = useLayerData(layerIds);

  const published = useMemo(() => layerIds.filter((id) => manifest?.layers[id]), [layerIds, manifest]);
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    if (!manifest || activeId) return;
    const def = site.defaultLayer && published.includes(site.defaultLayer) ? site.defaultLayer : published[0];
    if (def) setActiveId(def);
  }, [manifest, published, site.defaultLayer, activeId]);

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

  const active = activeId ? data[activeId] ?? null : null;
  const legend = active ? <Legend layer={active} config={LAYERS[active.id]} scheme={scheme} /> : null;
  const picker = (variant: "select" | "list") =>
    manifest && published.length > 0 ? (
      <LayerPicker ids={published} manifest={manifest} activeId={activeId} onChange={setActiveId} variant={variant} />
    ) : null;

  return (
    <div className="wm-app">
      <header className="wm-topbar">
        <h1>{site.name}</h1>
      </header>
      <div className="wm-mobilebar">
        {picker("select")}
        {legend && (
          <button className="wm-textbtn" aria-expanded={legendOpen} aria-controls="wm-legend-pop" onClick={() => setLegendOpen((o) => !o)}>
            {legendOpen ? "Hide legend" : "Legend"}
          </button>
        )}
      </div>
      <div className="wm-body">
        <aside className="wm-sidebar" aria-label="Layers and legend">
          {picker("list")}
          {legend}
          {manifestError && <p className="wm-stale">Layer list couldn't load. Boundaries still work.</p>}
        </aside>
        <main className="wm-main">
          <MapView
            center={site.defaultView.center}
            zoom={site.defaultView.zoom}
            bounds={site.defaultView.bounds}
            scheme={scheme}
            accent={accent}
            selectedFips={county?.fips ?? null}
            data={active}
            onSelectCounty={setCounty}
            onBasemapStatus={setBasemapOk}
          />
          {legendOpen && legend && (
            <div id="wm-legend-pop" className="wm-legend-pop">
              {legend}
            </div>
          )}
          {!basemapOk && (
            <div className="wm-banner" role="status">
              Street map couldn't load. County boundaries still work.
            </div>
          )}
          {!county && <div className="wm-hint">Tap a county for details</div>}
          {county && (
            <CountyPanel
              county={county}
              layerIds={layerIds}
              manifest={manifest}
              layerData={data}
              layerErrors={errors}
              activeId={activeId}
              scheme={scheme}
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
