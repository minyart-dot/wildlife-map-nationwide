// Saved pins live only on this device (localStorage). No accounts, nothing sent anywhere.
// Storage can be unavailable (private mode, blocked site data), so every access is guarded.
export interface SavedPin {
  id: string;
  lat: number;
  lon: number;
  label: string;
  saved: string; // ISO date
  /** County FIPS of the pin, once known (pins saved before this field get it when next opened). */
  fips?: string;
  /** "Gillespie County, TX", for the "changed since your last visit" notice. */
  county?: string;
  /**
   * Status code of the pin's county per layer (null = No data) as the user last saw it. Layers that
   * weren't loaded are simply absent. See pinChanges.ts.
   */
  snap?: Record<string, string | null>;
}

export type PinExtra = Pick<SavedPin, "fips" | "county" | "snap">;

const KEY = "wm-pins-v1";
const MAX = 50;

export function loadPins(): SavedPin[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as SavedPin[]) : [];
    return Array.isArray(list) ? list.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)) : [];
  } catch {
    return [];
  }
}

function store(list: SavedPin[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
    return true;
  } catch {
    return false;
  }
}

export const samePlace = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5;

/** Returns the new list, or null if the device won't store it. */
export function savePin(lat: number, lon: number, label: string, extra: PinExtra = {}): SavedPin[] | null {
  const list = loadPins().filter((p) => !samePlace(p, { lat, lon }));
  const pin: SavedPin = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    lat,
    lon,
    label,
    saved: new Date().toISOString().slice(0, 10),
    ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined)),
  };
  const next = [pin, ...list];
  return store(next) ? next.slice(0, MAX) : null;
}

export function removePin(id: string): SavedPin[] {
  const next = loadPins().filter((p) => p.id !== id);
  store(next);
  return next;
}

/**
 * Merge fields into saved pins by id (e.g. new snapshots). Returns the new list, or null if the
 * device won't store it. Pins not in `patches` are untouched.
 */
export function updatePins(patches: Record<string, PinExtra>): SavedPin[] | null {
  const next = loadPins().map((p) => (patches[p.id] ? { ...p, ...patches[p.id] } : p));
  return store(next) ? next.slice(0, MAX) : null;
}
