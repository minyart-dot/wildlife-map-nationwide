import { useEffect, useId, useMemo, useRef, useState } from "react";
import { LocateIcon, PinIcon, SearchIcon, TrashIcon } from "../icons";
import { loadGeoIndex, type GeoIndex } from "./geoData";
import { search, type SearchResult } from "./search";
import { fmtCoord } from "./url";
import type { SavedPin } from "./pins";

export interface FindPanelProps {
  onResult: (r: SearchResult) => void;
  onState: (st: string) => void;
  onCounty: (fips: string) => void;
  onLocate: () => void;
  locating: boolean;
  dropMode: boolean;
  onToggleDrop: () => void;
  pins: SavedPin[];
  onGoPin: (p: SavedPin) => void;
  onRemovePin: (id: string) => void;
  message?: string | null;
}

/** Find a place: search (town / ZIP / county), State → County, my location, drop pin, saved pins. */
export function FindPanel(props: FindPanelProps) {
  const { onResult, onState, onCounty, onLocate, locating, dropMode, onToggleDrop, pins, onGoPin, onRemovePin, message } = props;
  const [idx, setIdx] = useState<GeoIndex | null>(null);
  const [idxError, setIdxError] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [st, setSt] = useState("");
  const [fips, setFips] = useState("");
  const uid = useId();
  const seq = useRef(0);

  useEffect(() => {
    loadGeoIndex().then(setIdx, () => setIdxError(true));
  }, []);

  // Debounced search; only the latest query's results are shown.
  useEffect(() => {
    if (!idx) return;
    const mine = ++seq.current;
    if (!q.trim()) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = setTimeout(() => {
      search(q, idx)
        .then((r) => mine === seq.current && setResults(r))
        .catch(() => mine === seq.current && setResults([]))
        .finally(() => mine === seq.current && setSearching(false));
    }, 150);
    return () => clearTimeout(t);
  }, [q, idx]);

  const counties = useMemo(() => (idx && st ? idx.counties.filter((c) => c[3] === st).sort((a, b) => a[1].localeCompare(b[1])) : []), [idx, st]);

  const pick = (r: SearchResult) => {
    onResult(r);
    setQ("");
    setResults([]);
  };

  return (
    <section className="wm-find" aria-label="Find a place">
      <form
        role="search"
        className="wm-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (results[0]) pick(results[0]);
        }}
      >
        <label htmlFor={`${uid}-q`} className="wm-visually-hidden">
          Search for a town, ZIP code or county
        </label>
        <SearchIcon className="wm-search-icon" />
        <input
          id={`${uid}-q`}
          type="search"
          inputMode="search"
          autoComplete="off"
          placeholder={idx ? "Town, ZIP code or county" : idxError ? "Search unavailable" : "Loading search…"}
          disabled={!idx}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-describedby={`${uid}-status`}
        />
      </form>
      <p id={`${uid}-status`} className="wm-visually-hidden" aria-live="polite">
        {searching ? "Searching" : q ? `${results.length} ${results.length === 1 ? "result" : "results"}` : ""}
      </p>
      {q && !searching && results.length === 0 && idx && <p className="wm-find-empty">No matches. Try a town name, a 5-digit ZIP or a county.</p>}
      {results.length > 0 && (
        <ul className="wm-results">
          {results.map((r, i) => (
            <li key={`${r.kind}-${r.label}-${i}`}>
              <button type="button" onClick={() => pick(r)}>
                <span className="wm-result-label">{r.label}</span>
                <span className="wm-result-sub">{r.sub}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="wm-find-row">
        <label className="wm-field">
          <span>State</span>
          <select
            value={st}
            disabled={!idx}
            onChange={(e) => {
              setSt(e.target.value);
              setFips("");
              if (e.target.value) onState(e.target.value);
            }}
          >
            <option value="">Choose…</option>
            {idx?.states.map((s) => (
              <option key={s[0]} value={s[0]}>
                {s[1]}
              </option>
            ))}
          </select>
        </label>
        <label className="wm-field">
          <span>County</span>
          <select
            value={fips}
            disabled={!st}
            onChange={(e) => {
              setFips(e.target.value);
              if (e.target.value) onCounty(e.target.value);
            }}
          >
            <option value="">{st ? "Choose…" : "Pick a state first"}</option>
            {counties.map((c) => (
              <option key={c[0]} value={c[0]}>
                {c[2]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="wm-find-actions">
        <button type="button" className="wm-textbtn wm-btn-icon" onClick={onLocate} disabled={locating}>
          <LocateIcon /> {locating ? "Finding you…" : "Use my location"}
        </button>
        <button type="button" className="wm-textbtn wm-btn-icon" aria-pressed={dropMode} onClick={onToggleDrop}>
          <PinIcon /> {dropMode ? "Tap the map…" : "Drop a pin"}
        </button>
      </div>
      <p className="wm-find-tip">Tip: press and hold the map (or right-click) to drop a pin anytime.</p>
      {message && (
        <p className="wm-stale" role="status">
          {message}
        </p>
      )}

      {pins.length > 0 && (
        <>
          <h2 className="wm-legend-sub">Saved pins (this device)</h2>
          <ul className="wm-pins">
            {pins.map((p) => (
              <li key={p.id}>
                <button type="button" className="wm-pin-go" onClick={() => onGoPin(p)}>
                  <span className="wm-result-label">{p.label}</span>
                  <span className="wm-result-sub">{fmtCoord(p.lat, p.lon)}</span>
                </button>
                <button type="button" className="wm-iconbtn wm-iconbtn-sm" onClick={() => onRemovePin(p.id)} aria-label={`Remove saved pin ${p.label}`} title="Remove">
                  <TrashIcon />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
