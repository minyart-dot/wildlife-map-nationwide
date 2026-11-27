import { useCallback, useEffect, useState } from "react";
import type { CountyProps, SiteConfig } from "./types";
import { MapView } from "./MapView";
import { CountyPanel } from "./CountyPanel";
import type { ColorScheme } from "./style";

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

export function App({ site }: { site: SiteConfig }) {
  const scheme = useColorScheme();
  const [county, setCounty] = useState<CountyProps | null>(null);
  const [basemapOk, setBasemapOk] = useState(true);
  const close = useCallback(() => setCounty(null), []);

  useEffect(() => {
    document.documentElement.style.setProperty("--wm-primary", site.theme.primary);
    document.title = site.name;
  }, [site]);

  return (
    <div className="wm-app">
      <header className="wm-topbar">
        <h1>{site.name}</h1>
      </header>
      <main className="wm-main">
        <MapView
          center={site.defaultView.center}
          zoom={site.defaultView.zoom}
          bounds={site.defaultView.bounds}
          scheme={scheme}
          accent={scheme === "dark" ? site.theme.primaryDark ?? site.theme.primary : site.theme.primary}
          selectedFips={county?.fips ?? null}
          onSelectCounty={setCounty}
          onBasemapStatus={setBasemapOk}
        />
        {!basemapOk && (
          <div className="wm-banner" role="status">
            Street map couldn't load. County boundaries still work.
          </div>
        )}
        {!county && <div className="wm-hint">Tap a county for details</div>}
        {county && <CountyPanel county={county} onClose={close} />}
      </main>
      <footer className="wm-footer">
        <span>{site.disclaimer}</span>
      </footer>
    </div>
  );
}
