import type { Manifest } from "./contract";

export const GROUP_ORDER = ["Wildlife", "Pests and disease", "Land, rules and risk"];

export interface PickerProps {
  ids: string[];
  manifest: Manifest;
  activeId: string | null;
  onChange: (id: string) => void;
  /** "select" = grouped dropdown (phones), "list" = radio list (desktop sidebar). */
  variant: "select" | "list";
}

function grouped(ids: string[], manifest: Manifest) {
  const groups = new Map<string, { id: string; title: string }[]>();
  for (const id of ids) {
    const e = manifest.layers[id];
    if (!e) continue;
    if (!groups.has(e.group)) groups.set(e.group, []);
    groups.get(e.group)!.push({ id, title: e.title });
  }
  return [...groups.entries()].sort(([a], [b]) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b));
}

export function LayerPicker({ ids, manifest, activeId, onChange, variant }: PickerProps) {
  const groups = grouped(ids, manifest);
  if (variant === "select") {
    return (
      <label className="wm-picker-select">
        <span className="wm-visually-hidden">Map layer</span>
        <select value={activeId ?? ""} onChange={(e) => onChange(e.target.value)}>
          {groups.map(([g, items]) => (
            <optgroup key={g} label={g}>
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
    );
  }
  return (
    <fieldset className="wm-picker-list">
      <legend>Map layer</legend>
      {groups.map(([g, items]) => (
        <div key={g} className="wm-picker-group" role="group" aria-label={g}>
          <div className="wm-picker-group-title">{g}</div>
          {items.map((it) => (
            <label key={it.id} className="wm-picker-item">
              <input type="radio" name="wm-layer" value={it.id} checked={activeId === it.id} onChange={() => onChange(it.id)} />
              {it.title}
            </label>
          ))}
        </div>
      ))}
    </fieldset>
  );
}
