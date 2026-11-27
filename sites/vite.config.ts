// One Vite config for every site. Pick the site with the SITE env var (scripts/site.mjs sets it):
//   SITE=hunting → sites/hunting/site.config.ts, output sites/hunting/dist
// Sites differ only by their config (and optional public/ assets). No site-specific code.
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LAYERS } from "../packages/layers/src/index";

const here = dirname(fileURLToPath(import.meta.url));
const SITE = process.env.SITE || "default";
const siteDir = join(here, SITE);
const configPath = join(siteDir, "site.config.ts");
if (!existsSync(configPath)) throw new Error(`No site named "${SITE}" (missing ${configPath})`);

/** Load site.config.ts (it only imports types, so a plain TS → JS transform is enough). */
async function loadSite() {
  const { code } = transformSync(readFileSync(configPath, "utf8"), { loader: "ts", format: "esm" });
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)).default;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function sitePlugin(): Plugin {
  const VIRTUAL = "virtual:site-config";
  return {
    name: "wildlife-site",
    resolveId: (id) => (id === VIRTUAL ? configPath : null),
    async transformIndexHtml(html) {
      const site = await loadSite();
      const missing = site.layers.filter((id: string) => !(id in LAYERS));
      if (missing.length) console.log(`[${SITE}] layers listed in site.config.ts but not built yet (hidden until they exist): ${missing.join(", ")}`);
      const color = site.theme.primary;
      const icon = site.theme.logo
        ? `<link rel="icon" href="${esc(site.theme.logo)}" type="image/svg+xml" />`
        : `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(
            `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill='${color}' d='M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z'/></svg>`
          )}" />`;
      const head = [
        `<title>${esc(site.name)}</title>`,
        `<meta name="description" content="${esc(site.description ?? site.name)}" />`,
        `<meta name="theme-color" content="${esc(color)}" />`,
        `<meta property="og:title" content="${esc(site.name)}" />`,
        `<meta property="og:description" content="${esc(site.description ?? "")}" />`,
        icon,
        `<style>:root{--wm-primary:${esc(color)};--wm-accent:${esc(color)}}</style>`,
      ].join("\n    ");
      if (html.split("%SITE_HEAD%").length !== 2) throw new Error("sites/_template/index.html must contain %SITE_HEAD% exactly once");
      return html.replace("%SITE_HEAD%", head);
    },
  };
}

export default defineConfig({
  root: join(here, "_template"),
  // scripts/prepare-site.mjs assembles this folder: template public files + the site's own
  // public/ + boundary tiles + search index + layer data.
  publicDir: join(siteDir, ".public"),
  plugins: [react(), sitePlugin()],
  base: "./",
  build: {
    outDir: join(siteDir, "dist"),
    emptyOutDir: true,
    target: "es2020",
    // Hashed filenames under /assets/ are cached for a year (see _template/public/_headers).
    assetsDir: "assets",
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      // The map, plus the static data-review page (see _template/admin.ts).
      input: {
        main: join(here, "_template", "index.html"),
        admin: join(here, "_template", "admin.html"),
        // Lightweight pages without the map or React: embeddable county card + printable report.
        embed: join(here, "_template", "embed.html"),
        report: join(here, "_template", "report.html"),
      },
      output: { manualChunks: { maplibre: ["maplibre-gl"] } },
    },
  },
  server: { fs: { allow: [join(here, "..")] } },
});
