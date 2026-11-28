// "Changed since your last visit" for saved pins. Pure logic (tested in pinChanges.test.ts); the
// notice itself is PinChangesNotice.tsx. Everything runs in the browser against the static layer
// files the site already serves: no server, nothing sent anywhere.
//
// A snapshot is { [layerId]: code | null } for the pin's county: a category code, or null for
// "No data". A layer missing from the snapshot or not loaded now is unknown and never counts as a
// change; "No data" ↔ a category counts only when both sides come from loaded data.
import type { LayerFile } from "../layers/contract";
import type { SavedPin } from "./pins";

export type Snapshot = Record<string, string | null>;

export interface LayerChange {
  layerId: string;
  layer: string;
  from: string;
  to: string;
}

export interface PinChange {
  pin: SavedPin;
  changes: LayerChange[];
}

/** Status code of a county in a loaded layer: the category code, or null for No data (no record or unknown code). */
export function statusCode(layer: LayerFile, fips: string): string | null {
  const rec = layer.counties[fips];
  return rec && layer.categories.some((c) => c.code === rec.code) ? rec.code : null;
}

const labelOf = (layer: LayerFile, code: string | null) => (code === null ? "No data" : layer.categories.find((c) => c.code === code)?.label ?? code);

/** Snapshot of one county across the loaded layers (layers not in `data` are left out). */
export function snapshotFor(fips: string, layerIds: string[], data: Record<string, LayerFile | undefined>): Snapshot {
  const snap: Snapshot = {};
  for (const id of layerIds) {
    const layer = data[id];
    if (layer) snap[id] = statusCode(layer, fips);
  }
  return snap;
}

/** Layers whose status for this pin differs from its snapshot (only layers known on both sides). */
export function compareSnapshot(snap: Snapshot | undefined, fips: string, layerIds: string[], data: Record<string, LayerFile | undefined>): LayerChange[] {
  if (!snap) return [];
  const out: LayerChange[] = [];
  for (const id of layerIds) {
    const layer = data[id];
    if (!layer || !(id in snap)) continue;
    const before = snap[id];
    const now = statusCode(layer, fips);
    if (before !== now) out.push({ layerId: id, layer: layer.title, from: labelOf(layer, before), to: labelOf(layer, now) });
  }
  return out;
}

/** Pins with changes, in saved order. Pins without a county or a snapshot are skipped. */
export function findPinChanges(pins: SavedPin[], layerIds: string[], data: Record<string, LayerFile | undefined>): PinChange[] {
  return pins.flatMap((pin) => {
    if (!pin.fips) return [];
    const changes = compareSnapshot(pin.snap, pin.fips, layerIds, data);
    return changes.length ? [{ pin, changes }] : [];
  });
}

/**
 * Snapshot to store now. `acknowledge` (the user saw the notice): every loaded layer takes its
 * current value. Otherwise only layers missing from the snapshot are filled in silently, so a
 * change stays visible until the user has seen it. Layers not loaded keep their old value.
 * Returns null when nothing would change.
 */
export function nextSnapshot(snap: Snapshot | undefined, fips: string, layerIds: string[], data: Record<string, LayerFile | undefined>, acknowledge: boolean): Snapshot | null {
  const now = snapshotFor(fips, layerIds, data);
  const next: Snapshot = acknowledge ? { ...(snap ?? {}), ...now } : { ...now, ...(snap ?? {}) };
  const old = snap ?? {};
  const same = Object.keys(next).length === Object.keys(old).length && Object.keys(next).every((k) => k in old && old[k] === next[k]);
  return snap && same ? null : next;
}

/** One line of the notice: "Home (Gillespie County, TX) — Drought: D1 Moderate → D2 Severe". */
export function describePinChange(c: PinChange): string {
  const where = c.pin.county && !c.pin.label.includes(c.pin.county) ? `${c.pin.label} (${c.pin.county})` : c.pin.label;
  return `${where} — ${c.changes.map((x) => `${x.layer}: ${x.from} → ${x.to}`).join("; ")}`;
}

/** Layers worth loading to check saved pins: those in some pin's snapshot that this site shows and are published. */
export function layersToCheck(pins: SavedPin[], layerIds: string[], published: (id: string) => boolean): string[] {
  const want = new Set(pins.flatMap((p) => (p.fips && p.snap ? Object.keys(p.snap) : [])));
  return layerIds.filter((id) => want.has(id) && published(id));
}
