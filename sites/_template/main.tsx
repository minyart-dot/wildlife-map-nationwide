// Shared entry for every site. The site's config is swapped in at build time
// ("virtual:site-config" → sites/<SITE>/site.config.ts, see sites/vite.config.ts).
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@wildlife/core";
import site from "virtual:site-config";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App site={site} />
  </StrictMode>
);
