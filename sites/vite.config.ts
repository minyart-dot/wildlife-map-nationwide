// One Vite config for every site. Pick the site with the SITE env var (scripts/site.mjs sets it):
//   SITE=hunting → sites/hunting/site.config.ts, output sites/hunting/dist
// Sites differ only by their config (and optional public/ assets). No site-specific code.
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LAYERS } from "../packages/layers/src/index";
import { loadSiteConfig } from "../scripts/lib/load-ts.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SITE = process.env.SITE || "default";
const siteDir = join(here, SITE);
const configPath = join(siteDir, "site.config.ts");
if (!existsSync(configPath)) throw new Error(`No site named "${SITE}" (missing ${configPath})`);

/** Load site.config.ts (shared with scripts/county-pages.mjs). */
const loadSite = () => loadSiteConfig(siteDir);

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
      // Absolute URLs need the site's public address (site.config.ts `url`, else SITE_URL).
      const base = (site.url || process.env.SITE_URL || "").trim().replace(/\/+$/, "") || undefined;
      // og/site.png is written by scripts/county-pages.mjs unless OG_IMAGES=0.
      const ogImage = existsSync(join(siteDir, ".public", "og", "site.png")) ? (base ? `${base}/og/site.png` : "og/site.png") : undefined;
      const head = [
        `<title>${esc(site.name)}</title>`,
        `<meta name="description" content="${esc(site.description ?? site.name)}" />`,
        `<meta name="theme-color" content="${esc(color)}" />`,
        base && `<link rel="canonical" href="${esc(base)}/" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:site_name" content="${esc(site.name)}" />`,
        `<meta property="og:title" content="${esc(site.name)}" />`,
        `<meta property="og:description" content="${esc(site.description ?? "")}" />`,
        base && `<meta property="og:url" content="${esc(base)}/" />`,
        ogImage && `<meta property="og:image" content="${esc(ogImage)}" />`,
        ogImage && `<meta property="og:image:width" content="1200" />`,
        ogImage && `<meta property="og:image:height" content="630" />`,
        `<meta name="twitter:card" content="${ogImage ? "summary_large_image" : "summary"}" />`,
        ogImage && `<meta name="twitter:image" content="${esc(ogImage)}" />`,
        icon,
        // RSS change feeds (scripts/lib/feeds.mjs, written by scripts/county-pages.mjs).
        `<link rel="alternate" type="application/rss+xml" title="${esc(site.name)} updates" href="${esc(base ? `${base}/feeds/all.xml` : "/feeds/all.xml")}" />`,
        `<style>:root{--wm-primary:${esc(color)};--wm-accent:${esc(color)}}</style>`,
      ]
        .filter(Boolean)
        .join("\n    ");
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
