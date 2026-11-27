import type { SiteConfig } from "@wildlife/core";

// Placeholder name and colors (owner decision pending; see CLAUDE.md phase notes).
const site: SiteConfig = {
  name: "Wildlife Map (Hunting)",
  description: "Free county map for hunters: bears, mountain lions, feral hogs, rattlesnakes, CWD, public land and hunting rules.",
  // url: "https://<pages-project>.pages.dev", // public address: enables sitemap.xml + canonical links
  theme: { primary: "#5a4a1c", primaryDark: "#d8b45e", logo: "logo.svg" },
  defaultView: { center: [-98.5, 39.0], zoom: 3.3, bounds: [-124.8, 24.4, -66.9, 49.4] },
  layers: ["bear", "lion", "feral_hogs", "tx_deer", "tx_turkey", "tx_dove", "rattlesnakes", "cwd", "public_land", "hunting_rules"],
  defaultLayer: "feral_hogs",
  links: ["endangered", "hunting_regulations", "public_land", "wildfire"],
  disclaimer: "Informational only. Not legal advice. Confirm regulations and wildlife status with your state agency.",
};

export default site;
