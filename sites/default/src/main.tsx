import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@wildlife/core";
import site from "../site.config";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App site={site} />
  </StrictMode>
);
