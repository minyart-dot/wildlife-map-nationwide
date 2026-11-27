// Outside links shown in the county details panel ("Links" section).
//
// Each link builds a URL for one county, or returns null when it can't (then the panel shows
// nothing for it). Only use URL patterns that have been checked to work (HTTP 200) and only
// official or long-standing public sources. Sites pick links by id with `links` in
// site.config.ts (default: all, in the order below). The panel has no link-specific code.
import agencies from "./state-agencies.json";

/** The county fields a link can use (same shape as CountyProps in @wildlife/core). */
export interface LinkCounty {
  /** 5-digit county FIPS, e.g. "48029". */
  fips: string;
  name: string;
  full: string;
  /** State postal abbreviation, e.g. "TX". */
  st: string;
  state: string;
}

export interface LinkDef {
  id: string;
  /** Visible link text. */
  label: string;
  /** Optional one-line explanation under the link (may depend on the county). */
  description?: string | ((c: LinkCounty) => string | undefined);
  /** URL for this county, or null if this link can't be built for it. */
  url: (c: LinkCounty) => string | null;
}

export interface StateAgency {
  agency: string;
  home: string;
  /** Hunting regulations page. Missing when the state/district has none listed. */
  regulations?: string;
  /** Date the regulations URL was checked (HTTP 200), or false if not checked yet. */
  verified: string | false;
  note?: string;
}

// JSON imports widen `false` to boolean, hence the cast.
export const STATE_AGENCIES = agencies as Record<string, StateAgency>;

const FIPS = /^\d{5}$/;
/**
 * Connecticut's 9 planning regions (09110–09190) replaced its 8 counties in 2022. County-based
 * outside tools may still use the old county codes, so we don't build FIPS links for them.
 */
const isCtPlanningRegion = (fips: string) => /^091[1-9]0$/.test(fips);
const countyFips = (c: LinkCounty) => (FIPS.test(c.fips) && !isCtPlanningRegion(c.fips) ? c.fips : null);

export const LINKS: LinkDef[] = [
  {
    id: "endangered",
    label: "Endangered species in this county (USFWS)",
    description: "U.S. Fish and Wildlife Service list of federally listed species whose range includes this county.",
    url: (c) => {
      const f = countyFips(c);
      return f ? `https://ecos.fws.gov/ecp/report/species-listings-by-current-range-county?fips=${f}` : null;
    },
  },
  {
    id: "hunting_regulations",
    label: "State hunting regulations",
    description: (c) => {
      const a = STATE_AGENCIES[c.st];
      return a?.regulations ? `${a.agency}. Check the current regulation year. Not legal advice.` : undefined;
    },
    url: (c) => STATE_AGENCIES[c.st]?.regulations ?? null,
  },
  {
    id: "public_land",
    label: "Public lands data (USGS PAD-US)",
    description: "Overview of the national Protected Areas Database: who owns and manages public land.",
    url: () => "https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-overview",
  },
  {
    id: "wildfire",
    label: "Wildfire risk for this county (Wildfire Risk to Communities)",
    description: "USDA Forest Service wildfire risk overview for the county.",
    url: (c) => {
      const f = countyFips(c);
      return f ? `https://wildfirerisk.org/explore/overview/${f.slice(0, 2)}/${f}/` : null;
    },
  },
  {
    id: "drought",
    label: "State drought map (U.S. Drought Monitor)",
    description: "This week's drought map for the whole state.",
    url: (c) => (/^[A-Z]{2}$/.test(c.st) && c.st !== "DC" ? `https://droughtmonitor.unl.edu/CurrentMap/StateDroughtMonitor.aspx?${c.st}` : null),
  },
  {
    id: "invasive",
    label: "Invasive species reports (EDDMapS home page)",
    description: "EDDMapS collects invasive species reports. Opens the home page; search there for your county.",
    url: () => "https://www.eddmaps.org/",
  },
];

/** Links for a site, in the site's order. `ids` undefined = all links. Unknown ids are skipped. */
export function linksFor(ids?: string[]): LinkDef[] {
  if (!ids) return LINKS;
  return ids.map((id) => LINKS.find((l) => l.id === id)).filter((l): l is LinkDef => !!l);
}
