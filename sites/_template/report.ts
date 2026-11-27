// Printable county risk report (/report.html). Lightweight entry: no map library, no React.
// See packages/core/src/report/report.ts and README "Embed a county card / print a report".
import { renderReport } from "@wildlife/core/src/report/report";
import site from "virtual:site-config";

const root = document.getElementById("report")!;
renderReport(site, root).finally(() => root.setAttribute("aria-busy", "false"));
