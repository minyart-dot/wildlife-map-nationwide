import tiles from "../../../tiles/tiles.json";

/**
 * Basemap styles. This is the ONLY place the basemap provider is named.
 * OpenFreeMap: free, no key, no usage limits. If that ever changes, point these at a
 * self-hosted Protomaps style whose PMTiles live on R2 (see CLAUDE.md, zero-cost rule).
 */
export const BASEMAP_STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

/** How long to wait for the basemap style before falling back to a plain background. */
export const BASEMAP_TIMEOUT_MS = 6000;

/**
 * County/state boundary PMTiles. Served as a static file by Cloudflare Pages (same origin),
 * fetched with HTTP range requests. The version in the filename busts caches when rebuilt.
 */
export const BOUNDARIES_FILE = tiles.file;
// Functions, not constants, so importing this module never touches `document` (keeps the
// pure find/layer modules testable in Node). Same values as before: resolved against the page URL.
export const boundariesUrl = () => `pmtiles://${new URL(`tiles/${tiles.file}`, document.baseURI).href}`;
export const BOUNDARIES_ATTRIBUTION =
  `<a href="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html" target="_blank" rel="noopener">U.S. Census Bureau</a> (cb_${tiles.censusYear}, 1:500k)`;

/** Find-a-place index files (built with the boundaries; see scripts/fetch-tiles.mjs). */
export const geoBase = () => new URL(`tiles/geo-${tiles.version}/`, document.baseURI);
