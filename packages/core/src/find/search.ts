// Search towns, ZIP codes, counties and states from the static index. Runs in the browser.
import { bboxOf, loadPlaces, loadZips, placeKey, type BBox, type GeoIndex } from "./geoData";

export interface SearchResult {
  kind: "place" | "zip" | "county" | "state";
  label: string;
  sub: string;
  lat?: number;
  lon?: number;
  bbox?: BBox;
  fips?: string | null;
}

/** Lowercase, no accents or periods, "saint" → "st", single spaces. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/-/g, " ")
    .replace(/\bsaint\b/g, "st")
    .replace(/\bsainte\b/g, "ste")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Split "san antonio, tx" / "san antonio texas" / "las cruces new mexico" into name + state filter.
 * The state is the last 1–3 words (longest match first, so "west virginia" beats "virginia");
 * a query that is only a state name ("west virginia") is not split.
 */
export function splitState(q: string, idx: GeoIndex): { name: string; st: string | null } {
  const byName = new Map([...idx.stateName].map(([st, name]) => [normalize(name), st]));
  const words = q.replace(/,/g, " ").split(" ").filter(Boolean);
  if (byName.has(words.join(" "))) return { name: q, st: null };
  for (let k = Math.min(3, words.length - 1); k >= 1; k--) {
    const tail = words.slice(-k).join(" ");
    const st = k === 1 && tail.length === 2 && idx.stateName.has(tail.toUpperCase()) ? tail.toUpperCase() : byName.get(tail);
    if (st) return { name: words.slice(0, -k).join(" "), st };
  }
  return { name: q, st: null };
}

const countyLabel = (fips: string | null | undefined, idx: GeoIndex) => {
  const c = fips ? idx.byFips.get(fips) : undefined;
  return c ? `${c[2]}, ${c[3]}` : "";
};

export async function search(raw: string, idx: GeoIndex, limit = 8): Promise<SearchResult[]> {
  const q = normalize(raw);
  if (!q) return [];

  // ZIP codes (3–5 digits)
  if (/^\d{3,5}$/.test(q)) {
    const rows = await loadZips(q.slice(0, 2));
    return rows
      .filter((z) => z[0].startsWith(q))
      .slice(0, limit)
      .map((z) => ({ kind: "zip", label: `ZIP ${z[0]}`, sub: countyLabel(z[3], idx), lat: z[1], lon: z[2], fips: z[3] }));
  }
  if (q.length < 2) return [];

  const { name, st } = splitState(q, idx);
  const results: (SearchResult & { score: number; area: number })[] = [];
  const score = (n: string, base: number) => (n === name ? base + 100 : n.startsWith(name) ? base + 50 : n.includes(" " + name) ? base : -1);

  for (const s of idx.states) {
    const sc = score(normalize(s[1]), 30);
    if (sc >= 0 && !st) results.push({ kind: "state", label: s[1], sub: "State", bbox: bboxOf(s), score: sc, area: 0 });
  }
  for (const c of idx.counties) {
    if (st && c[3] !== st) continue;
    const sc = Math.max(score(normalize(c[1]), 20), score(normalize(c[2]), 20));
    if (sc >= 0) results.push({ kind: "county", label: c[2], sub: idx.stateName.get(c[3]) ?? c[3], bbox: bboxOf(c), fips: c[0], score: sc, area: 0 });
  }
  for (const p of await loadPlaces(placeKey(name))) {
    if (st && p[1] !== st) continue;
    const sc = score(normalize(p[0]), p[5] === 0 ? 25 : 10);
    if (sc >= 0) {
      const county = p[4] ? idx.byFips.get(p[4]) : undefined;
      results.push({
        kind: "place",
        label: `${p[0]}, ${p[1]}`,
        sub: [county?.[2], p[5] === 1 ? "unincorporated" : ""].filter(Boolean).join(" · "),
        lat: p[2],
        lon: p[3],
        fips: p[4],
        score: sc,
        area: p[6] ?? 0,
      });
    }
  }
  return results
    .sort((a, b) => b.score - a.score || b.area - a.area || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map(({ score: _s, area: _a, ...r }) => r);
}
