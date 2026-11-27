// Load TypeScript modules from Node build scripts (and from sites/vite.config.ts) without a
// separate compile step: esbuild bundles the file and its imports (JSON included) into one ES
// module, which is then imported from a data: URL. Type-only imports disappear.
import { buildSync } from "esbuild";
import { join } from "node:path";

/** Import a .ts file (bundled with its imports). Returns the module namespace. */
export async function importTs(file) {
  const { outputFiles } = buildSync({ entryPoints: [file], bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
}

/** Load sites/<name>/site.config.ts (its default export, a SiteConfig). */
export async function loadSiteConfig(siteDir) {
  return (await importTs(join(siteDir, "site.config.ts"))).default;
}
