/** Per-site configuration. Each /sites/<name>/site.config.ts default-exports one of these. */
export interface SiteConfig {
  /** Site name shown in the header and the page title. */
  name: string;
  /** Short description for search engines and link previews. */
  description?: string;
  /**
   * Public base URL of the deployed site, no trailing slash, e.g. "https://wildlife-hunting.pages.dev".
   * Used for canonical links, og:url / og:image and sitemap.xml (scripts/county-pages.mjs). Optional:
   * the SITE_URL env var is the fallback; with neither, those absolute URLs are left out.
   */
  url?: string;
  theme: {
    /** Brand color (header, selection outline). Must meet WCAG AA against white text. */
    primary: string;
    /** Lighter brand color for dark mode (map selection outline). Defaults to primary. */
    primaryDark?: string;
    logo?: string;
  };
  /**
   * Initial map view. If `bounds` ([west, south, east, north]) is given, the map fits it to the
   * screen (works on any phone width); otherwise it uses center + zoom.
   */
  defaultView: { center: [number, number]; zoom: number; bounds?: [number, number, number, number] };
  /** Layer ids this site shows (layer engine arrives in Phase 2). */
  layers: string[];
  defaultLayer?: string;
  /**
   * Outside links shown in the details panel, by id from packages/layers/src/links.ts, in this
   * order. Leave out to show every link; [] shows none. Unknown ids are skipped.
   */
  links?: string[];
  disclaimer: string;
  /** Show the state's hunting and fishing licence basics in the county panel (default true). */
  licenses?: boolean;
}

/** Properties carried by each county feature in the boundary tiles (see tiles/build.sh). */
export interface CountyProps {
  /** 5-digit county FIPS (Census GEOID), e.g. "48029". */
  fips: string;
  /** Short name, e.g. "Bexar". */
  name: string;
  /** Full legal/statistical name, e.g. "Bexar County", "Orleans Parish", "Richmond city". */
  full: string;
  /** State postal abbreviation, e.g. "TX". */
  st: string;
  /** State name, e.g. "Texas". */
  state: string;
}
