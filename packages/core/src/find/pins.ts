// Saved pins live only on this device (localStorage). No accounts, nothing sent anywhere.
// Storage can be unavailable (private mode, blocked site data), so every access is guarded.
export interface SavedPin {
  id: string;
  lat: number;
  lon: number;
  label: string;
  saved: string; // ISO date
}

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
export function savePin(lat: number, lon: number, label: string): SavedPin[] | null {
  const list = loadPins().filter((p) => !samePlace(p, { lat, lon }));
  const pin: SavedPin = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, lat, lon, label, saved: new Date().toISOString().slice(0, 10) };
  const next = [pin, ...list];
  return store(next) ? next.slice(0, MAX) : null;
}

export function removePin(id: string): SavedPin[] {
  const next = loadPins().filter((p) => p.id !== id);
  store(next);
  return next;
}
