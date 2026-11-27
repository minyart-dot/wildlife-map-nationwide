import type { SiteConfig } from "@wildlife/core";

// General site: every layer. Also the one `npm run dev` opens.
const site: SiteConfig = {
  name: "Wildlife Map",
  description: "Free county map of U.S. wildlife, pests, disease and land risk.",
  // url: "https://<pages-project>.pages.dev", // public address: enables sitemap.xml + canonical links
  theme: { primary: "#1f6f5c", primaryDark: "#4fd1a5" },
  // Lower 48. Alaska and Hawaii are a pan or a search away.
  defaultView: { center: [-98.5, 39.0], zoom: 3.3, bounds: [-124.8, 24.4, -66.9, 49.4] },
  layers: [
    // Wildlife
    "bear", "lion", "feral_hogs", "bees", "rattlesnakes",
    // Pests and disease
    "fire_ants", "cwd", "screwworm", "lyme", "hpai",
    // Land, rules and risk
    "endangered", "hunting_rules", "tx_deer", "tx_turkey", "tx_dove", "drought", "wildfire", "public_land", "invasive",
  ],
  defaultLayer: "feral_hogs",
  disclaimer: "Informational only. Not legal advice. Confirm regulations and wildlife status with your state agency.",
};

export default site;
