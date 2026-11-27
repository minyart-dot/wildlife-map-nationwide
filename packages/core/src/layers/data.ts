// Lazy loading of the manifest and layer files. All static files on the same origin
// (Cloudflare Pages); each layer file is fetched once, only when needed.
import type { LayerFile, Manifest } from "./contract";

const base = () => new URL("data/", document.baseURI);

let manifestPromise: Promise<Manifest> | null = null;
const layerPromises = new Map<string, Promise<LayerFile>>();

export function loadManifest(): Promise<Manifest> {
  if (!manifestPromise) {
    manifestPromise = fetch(new URL("manifest.json", base())).then((r) => {
      if (!r.ok) throw new Error(`manifest HTTP ${r.status}`);
      return r.json() as Promise<Manifest>;
    });
    manifestPromise.catch(() => (manifestPromise = null)); // allow retry
  }
  return manifestPromise;
}

export function loadLayer(manifest: Manifest, id: string): Promise<LayerFile> {
  const entry = manifest.layers[id];
  if (!entry) return Promise.reject(new Error(`Layer ${id} is not published`));
  let p = layerPromises.get(entry.file);
  if (!p) {
    p = fetch(new URL(`layers/${entry.file}`, base())).then((r) => {
      if (!r.ok) throw new Error(`${id} HTTP ${r.status}`);
      return r.json() as Promise<LayerFile>;
    });
    p.catch(() => layerPromises.delete(entry.file));
    layerPromises.set(entry.file, p);
  }
  return p;
}
