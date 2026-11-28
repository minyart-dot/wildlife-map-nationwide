// "Changes since your last visit" for saved pins. Lazy-loaded by App only when a saved pin has a
// county and a snapshot. Loads (from the browser cache, usually) only the layers those snapshots
// cover, compares, and shows a dismissible notice. Dismiss = remember the current statuses.
import { useEffect, useState } from "react";
import type { Manifest } from "../layers/contract";
import type { LayerFile } from "../layers/contract";
import { loadLayer } from "../layers/data";
import { CloseIcon } from "../icons";
import { loadPins, updatePins, type PinExtra, type SavedPin } from "./pins";
import { describePinChange, findPinChanges, layersToCheck, nextSnapshot, type PinChange } from "./pinChanges";

interface Props {
  manifest: Manifest;
  /** Layers this site shows (registry ∩ site config). */
  layerIds: string[];
  onOpenPin: (pin: SavedPin) => void;
  onPinsChange: (pins: SavedPin[]) => void;
}

export default function PinChangesNotice({ manifest, layerIds, onOpenPin, onPinsChange }: Props) {
  const [found, setFound] = useState<{ changes: PinChange[]; data: Record<string, LayerFile> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pins = loadPins();
      const ids = layersToCheck(pins, layerIds, (id) => Boolean(manifest.layers[id]));
      if (!ids.length) return;
      const settled = await Promise.allSettled(ids.map((id) => loadLayer(manifest, id)));
      if (cancelled) return;
      // A layer that failed to load is simply unknown: never reported as a change.
      const data: Record<string, LayerFile> = {};
      settled.forEach((r, i) => {
        if (r.status === "fulfilled") data[ids[i]] = r.value;
      });
      // Fill in layers missing from a snapshot without announcing them.
      const patches: Record<string, PinExtra> = {};
      for (const p of pins) {
        const snap = p.fips ? nextSnapshot(p.snap, p.fips, layerIds, data, false) : null;
        if (snap) patches[p.id] = { snap };
      }
      if (Object.keys(patches).length) {
        const next = updatePins(patches);
        if (next) onPinsChange(next);
      }
      const changes = findPinChanges(pins, layerIds, data);
      if (changes.length) setFound({ changes, data });
    })();
    return () => {
      cancelled = true;
    };
    // Runs once per app load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!found) return null;

  const dismiss = () => {
    const patches: Record<string, PinExtra> = {};
    for (const p of loadPins()) {
      const snap = p.fips ? nextSnapshot(p.snap, p.fips, layerIds, found.data, true) : null;
      if (snap) patches[p.id] = { snap };
    }
    const next = updatePins(patches);
    if (next) onPinsChange(next);
    setFound(null);
  };

  return (
    <section className="wm-changes" role="status" aria-label="Changes since your last visit">
      <div className="wm-changes-head">
        <h2 className="wm-changes-title">Changes since your last visit</h2>
        <button type="button" className="wm-iconbtn-sm wm-changes-close" onClick={dismiss} aria-label="Dismiss: mark these changes as seen" title="Dismiss (mark as seen)">
          <CloseIcon />
        </button>
      </div>
      <ul className="wm-changes-list">
        {found.changes.map((c) => (
          <li key={c.pin.id}>
            <button type="button" className="wm-linkbtn wm-changes-item" onClick={() => onOpenPin(c.pin)} title="Open this saved pin">
              {describePinChange(c)}
            </button>
          </li>
        ))}
      </ul>
      <p className="wm-changes-foot">
        For your saved pins on this device.{" "}
        <button type="button" className="wm-linkbtn" onClick={dismiss}>
          Mark as seen
        </button>
      </p>
    </section>
  );
}
