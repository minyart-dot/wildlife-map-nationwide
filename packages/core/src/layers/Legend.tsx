import type { LayerConfig } from "@wildlife/layers";
import { CONFIDENCE_LABEL, formatDate, isStale, type Confidence, type LayerFile } from "./contract";
import { Swatch } from "./Swatch";
import type { Scheme } from "./paint";
import { RssIcon } from "../icons";

/** Help text for every "Follow updates" feed link (same wording as the county pages and feeds). */
export const FEED_HELP = "Paste this link into any feed reader or email-digest app (many are free) to be notified when this layer changes.";

const REFRESH_WORD: Record<LayerFile["refresh"], string> = {
  daily: "daily",
  weekly: "weekly",
  monthly: "monthly",
  quarterly: "quarterly",
  annual: "yearly",
};

/** Legend generated entirely from the layer file (plus an optional note from the layer config). */
export function Legend({ layer, config, scheme, feedHref }: { layer: LayerFile; config?: LayerConfig; scheme: Scheme; feedHref?: string }) {
  const stale = isStale(layer.asOf, layer.refresh);
  const used = new Set(Object.values(layer.counties).map((r) => r.confidence));
  const confidences = (["official", "regional", "state"] as Confidence[]).filter((c) => used.has(c));
  const sampleCat = layer.categories.find((c) => c.color !== "neutral") ?? layer.categories[0];

  return (
    <section className="wm-legend" aria-label={`Legend: ${layer.title}`}>
      <h2 className="wm-legend-title">{layer.title}</h2>
      <p className="wm-legend-asof">
        As of <time dateTime={layer.asOf}>{formatDate(layer.asOf)}</time> · updated {REFRESH_WORD[layer.refresh]}
      </p>
      {stale && (
        <p className="wm-stale" role="status">
          This data is older than its {REFRESH_WORD[layer.refresh]} update schedule. Check the source for newer information.
        </p>
      )}
      {layer.description && <p className="wm-legend-desc">{layer.description}</p>}
      <ul className="wm-legend-list">
        {layer.categories.map((c) => (
          <li key={c.code}>
            <Swatch category={c} scheme={scheme} />
            {c.label}
          </li>
        ))}
        <li>
          <Swatch scheme={scheme} />
          No data
        </li>
      </ul>
      {confidences.length > 0 && (
        <>
          <h3 className="wm-legend-sub">Confidence</h3>
          <ul className="wm-legend-list">
            {confidences.map((c) => (
              <li key={c}>
                <Swatch category={sampleCat} scheme={scheme} confidence={c} />
                <span>
                  <strong>{CONFIDENCE_LABEL[c].short}</strong>: {CONFIDENCE_LABEL[c].long}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {config?.legendNote && <p className="wm-legend-note">{config.legendNote}</p>}
      {layer.coverageNote && <p className="wm-legend-note">{layer.coverageNote}</p>}
      {feedHref && (
        <p className="wm-legend-feed">
          <a href={feedHref} type="application/rss+xml" title={FEED_HELP} aria-label={`Follow updates to ${layer.title} (RSS feed)`}>
            <RssIcon width={16} height={16} />
            Follow updates
          </a>
          <span className="wm-legend-feed-help">{FEED_HELP}</span>
        </p>
      )}
    </section>
  );
}
