import type { SiteConfig } from "@wildlife/core";

// Placeholder site. Phase 6 adds the hunting and ranch sites as siblings of this folder.
const site: SiteConfig = {
  name: "Wildlife Map",
  description: "Free county map of U.S. wildlife, pests, disease and land risk.",
  theme: { primary: "#1f6f5c", primaryDark: "#4fd1a5" },
  // Lower 48. Alaska and Hawaii are a pan away (Phase 4 adds state/county search).
  defaultView: { center: [-98.5, 39.0], zoom: 3.3, bounds: [-124.8, 24.4, -66.9, 49.4] },
  layers: ["feral_hogs"],
  defaultLayer: "feral_hogs",
  disclaimer: "Informational only. Not legal advice. Confirm regulations and wildlife status with your state agency.",
};

export default site;
