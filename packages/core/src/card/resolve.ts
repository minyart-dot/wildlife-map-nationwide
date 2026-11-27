// County → one status row per layer. Shared by the embed card, the printable report (and anything
// else that lists a county's statuses outside the map). Pure: no fetching, no DOM.
// Rules (CLAUDE.md §2): a missing county is "No data" (never "none"), every status keeps its
// source, date and confidence, and stale layers are flagged.
import { CONFIDENCE_LABEL, isStale, type Category, type CountyRecord, type LayerFile, type Manifest, type Refresh, type Source } from "../layers/contract";

export type RowState =
  /** The site lists the layer but no data file is published yet. */
  | "unpublished"
  /** The data file failed to load. */
  | "error"
  /** The layer is loaded but has no status for this county. */
  | "nodata"
  | "status";

export interface StatusRow {
  id: string;
  title: string;
  state: RowState;
  /** Layer-wide "as of" date (from the data file, or the manifest if the file isn't loaded). */
  asOf?: string;
  refresh?: Refresh;
  /** True when asOf is older than the layer's refresh interval allows. */
  stale: boolean;
  /** Shown with "No data": what the layer doesn't cover yet. */
  coverageNote?: string;
  /** Labeling rule from the layer registry, e.g. "Range estimates, not sightings." */
  legendNote?: string;
  /** Set when state === "status". */
  category?: Category;
  record?: CountyRecord;
  source?: Source;
  /** "Official" / "Regional" / "Statewide" and its long form. */
  confidence?: { short: string; long: string };
}

export function resolveRows(
  fips: string,
  ids: string[],
  manifest: Manifest | null,
  files: Record<string, LayerFile | undefined>,
  errors: Record<string, unknown> = {},
  opts: { now?: Date; legendNotes?: Record<string, string | undefined> } = {}
): StatusRow[] {
  return ids.map((id) => {
    const entry = manifest?.layers[id];
    const file = files[id];
    const base = {
      id,
      title: file?.title ?? entry?.title ?? id,
      asOf: file?.asOf ?? entry?.asOf,
      refresh: file?.refresh ?? entry?.refresh,
      legendNote: opts.legendNotes?.[id],
    };
    const stale = base.asOf && base.refresh ? isStale(base.asOf, base.refresh, opts.now) : false;
    if (!entry) return { ...base, state: "unpublished", stale: false };
    if (!file) return { ...base, state: errors[id] ? "error" : "unpublished", stale };
    const record = file.counties[fips];
    const category = record && file.categories.find((c) => c.code === record.code);
    if (!record || !category) return { ...base, state: "nodata", stale, coverageNote: file.coverageNote };
    return {
      ...base,
      state: "status",
      stale,
      category,
      record,
      source: file.sources[record.source],
      confidence: CONFIDENCE_LABEL[record.confidence],
    };
  });
}

/** One-line plain-text status, e.g. "Widespread (Official)" or "No data". */
export function statusText(r: StatusRow): string {
  if (r.state === "status") return `${r.category!.label} (${r.confidence!.short})`;
  if (r.state === "error") return "Couldn't load";
  if (r.state === "unpublished") return "No data (layer not published yet)";
  return "No data";
}
