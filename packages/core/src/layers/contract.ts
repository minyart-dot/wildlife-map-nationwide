// The shared layer data contract. Every /data/<id>.<hash>.json file has this shape, so the UI
// never needs layer-specific code. Validated at build time by pipeline/lib/validate.mjs.

export type Confidence = "official" | "regional" | "state";
export type Refresh = "daily" | "weekly" | "monthly" | "quarterly" | "annual";

export interface Category {
  code: string;
  label: string;
  /** "#RRGGBB", or "neutral" for the theme's neutral gray. */
  color: string;
  pattern?: "hatch";
}

export interface CountyRecord {
  code: string;
  note?: string;
  confidence: Confidence;
  source: string;
  updated: string;
}

export interface LayerPoint {
  lat: number;
  lon: number;
  label: string;
  date: string;
  confirmed: boolean;
  /** Always true for news-report locations: shown as approximate. */
  approx: boolean;
  source: string;
}

export interface Source {
  title: string;
  url: string;
  retrieved: string;
}

export interface LayerFile {
  id: string;
  title: string;
  group: string;
  asOf: string;
  refresh: Refresh;
  description?: string;
  coverageNote?: string;
  categories: Category[];
  counties: Record<string, CountyRecord>;
  points?: LayerPoint[];
  sources: Record<string, Source>;
}

export interface ManifestEntry {
  file: string;
  title: string;
  group: string;
  asOf: string;
  refresh: Refresh;
  counties: number;
  points: number;
  bytes: number;
}

export interface Manifest {
  layers: Record<string, ManifestEntry>;
}

export const CONFIDENCE_LABEL: Record<Confidence, { short: string; long: string }> = {
  official: { short: "Official", long: "Agency county list" },
  regional: { short: "Regional", long: "Agency describes a region; counties assigned by us" },
  state: { short: "Statewide", long: "One status for the whole state" },
};

/** Days after asOf before a layer counts as overdue for refresh (schedule + grace). */
export const STALE_AFTER_DAYS: Record<Refresh, number> = {
  daily: 2,
  weekly: 10,
  monthly: 40,
  quarterly: 100,
  annual: 400,
};

export function isStale(asOf: string, refresh: Refresh, now = new Date()): boolean {
  const t = Date.parse(asOf + "T00:00:00Z");
  if (Number.isNaN(t)) return true;
  return (now.getTime() - t) / 86_400_000 > STALE_AFTER_DAYS[refresh];
}

/** "2026-11-27" -> "Nov 27, 2026" (UTC, so it never shifts a day). */
export function formatDate(iso: string): string {
  const parts = iso.split("-").map(Number);
  if (parts.length === 1) return String(parts[0]);
  const d = new Date(Date.UTC(parts[0], (parts[1] ?? 1) - 1, parts[2] ?? 1));
  return d.toLocaleDateString("en-US", parts.length === 2 ? { month: "short", year: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
