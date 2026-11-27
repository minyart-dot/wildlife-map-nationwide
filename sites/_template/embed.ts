// Embeddable county risk card (/embed.html). Lightweight entry: no map library, no React.
// See packages/core/src/embed/embed.ts and README "Embed a county card / print a report".
import { renderEmbed } from "@wildlife/core/src/embed/embed";
import site from "virtual:site-config";

renderEmbed(site, document.getElementById("card")!);
