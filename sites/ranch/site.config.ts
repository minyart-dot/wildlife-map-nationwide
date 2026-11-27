import type { SiteConfig } from "@wildlife/core";

// Placeholder name and colors (owner decision pending; see CLAUDE.md phase notes).
const site: SiteConfig = {
  name: "Wildlife Map (Ranch)",
  description: "Free county map for ranchers and farmers: feral hogs, screwworm, fire ants, Africanized bees, drought and wildfire risk.",
  // url: "https://<pages-project>.pages.dev", // public address: enables sitemap.xml + canonical links
  theme: { primary: "#8a3412", primaryDark: "#f3a873", logo: "logo.svg" },
  defaultView: { center: [-98.5, 39.0], zoom: 3.3, bounds: [-124.8, 24.4, -66.9, 49.4] },
  layers: ["feral_hogs", "screwworm", "fire_ants", "bees", "drought", "wildfire"],
  defaultLayer: "feral_hogs",
  links: ["drought", "wildfire", "invasive", "endangered"],
  disclaimer: "Informational only. Not legal advice. Confirm regulations and wildlife status with your state agency.",
};

export default site;
