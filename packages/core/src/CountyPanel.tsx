import { useEffect } from "react";
import type { LinkDef } from "@wildlife/layers";
import type { CountyProps } from "./types";
import { CloseIcon, ShareIcon, StarIcon, TrashIcon } from "./icons";
import { fmtCoord } from "./find/url";
import { CONFIDENCE_LABEL, formatDate, type LayerFile, type Manifest } from "./layers/contract";
import { Swatch } from "./layers/Swatch";
import type { Scheme } from "./layers/paint";
import { SponsorSlot } from "./commerce/SponsorSlot";
import { LicenseCard } from "./licenses/LicenseCard";
import { HelpfulProducts } from "./commerce/HelpfulProducts";
import { EmbedAction, ReportLink } from "./card/PanelActions";

export interface PanelPin {
  lat: number;
  lon: number;
  label?: string;
}

export interface CountyPanelProps {
  /** null when a pin is outside every county we cover. */
  county: CountyProps | null;
  pin: PanelPin | null;
  pinSaved: boolean;
  onSavePin: () => void;
  onClearPin: () => void;
  onShare: () => void;
  /** Short status line, e.g. "Link copied". */
  message?: string | null;
  /** Every layer this site shows, in display order. */
  layerIds: string[];
  manifest: Manifest | null;
  layerData: Record<string, LayerFile>;
  layerErrors: Record<string, string>;
  activeId: string | null;
  scheme: Scheme;
  /** Outside links this site shows (from the links registry), in display order. */
  links: LinkDef[];
  /** Show the state licence card (site.licenses !== false). */
  showLicenses?: boolean;
  onClose: () => void;
}

/** "Links" list: every link that can be built for this county. Nothing at all if none can. */
function CountyLinks({ county, links }: { county: CountyProps; links: LinkDef[] }) {
  const items = links.flatMap((l) => {
    const href = l.url(county);
    if (!href) return [];
    const description = typeof l.description === "function" ? l.description(county) : l.description;
    return [{ id: l.id, label: l.label, href, description }];
  });
  if (items.length === 0) return null;
  return (
    <section className="wm-links" aria-labelledby="wm-links-title">
      <h3 id="wm-links-title" className="wm-links-title">
        Links
      </h3>
      <ul className="wm-links-list">
        {items.map((it) => (
          <li key={it.id}>
            <a href={it.href} target="_blank" rel="noopener">
              {it.label}
              <span className="wm-visually-hidden"> (opens in a new tab)</span>
            </a>
            {it.description && <p className="wm-links-desc">{it.description}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LayerRow({ id, county, manifest, data, error, active, scheme }: {
  id: string;
  county: CountyProps;
  manifest: Manifest | null;
  data?: LayerFile;
  error?: string;
  active: boolean;
  scheme: Scheme;
}) {
  const title = data?.title ?? manifest?.layers[id]?.title ?? id;
  let body: JSX.Element;

  if (!manifest?.layers[id]) {
    body = <p className="wm-row-status">No data <span className="wm-muted">(layer not published yet)</span></p>;
  } else if (error) {
    body = <p className="wm-row-status">Couldn't load this layer. Check your connection and try again.</p>;
  } else if (!data) {
    body = <p className="wm-row-status wm-muted">Loading…</p>;
  } else {
    const rec = data.counties[county.fips];
    const cat = rec && data.categories.find((c) => c.code === rec.code);
    if (!rec || !cat) {
      body = (
        <p className="wm-row-status">
          <Swatch scheme={scheme} /> No data
          {data.coverageNote && <span className="wm-row-note">{data.coverageNote}</span>}
        </p>
      );
    } else {
      const src = data.sources[rec.source];
      body = (
        <>
          <p className="wm-row-status">
            <Swatch category={cat} scheme={scheme} confidence={rec.confidence} />
            <strong>{cat.label}</strong>
            <span className={`wm-badge wm-badge-${rec.confidence}`} title={CONFIDENCE_LABEL[rec.confidence].long}>
              {CONFIDENCE_LABEL[rec.confidence].short}
            </span>
          </p>
          {rec.note && <p className="wm-row-note">{rec.note}</p>}
          <p className="wm-row-meta">
            {src ? (
              <a href={src.url} target="_blank" rel="noopener">
                {src.title}
              </a>
            ) : (
              "Source not listed"
            )}
            {" · "}updated <time dateTime={rec.updated}>{formatDate(rec.updated)}</time>
          </p>
        </>
      );
    }
  }

  return (
    <li className={`wm-row${active ? " wm-row-active" : ""}`}>
      <h3 className="wm-row-title">{title}</h3>
      {body}
      {active && <HelpfulProducts layerId={id} />}
    </li>
  );
}

/** Details panel: bottom sheet on phones, side panel on desktop. One row per layer the site shows. */
export function CountyPanel(props: CountyPanelProps) {
  const { county, pin, pinSaved, onSavePin, onClearPin, onShare, message, layerIds, manifest, layerData, layerErrors, activeId, scheme, links, onClose, showLicenses = true } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <aside className="wm-panel" role="dialog" aria-modal="false" aria-labelledby="wm-panel-title">
      <div className="wm-panel-grip" aria-hidden="true" />
      <header className="wm-panel-head">
        <div>
          <h2 id="wm-panel-title">{pin ? pin.label || "Dropped pin" : county?.full || county?.name}</h2>
          {pin && (
            <p className="wm-panel-sub">
              <span className="wm-coords">{fmtCoord(pin.lat, pin.lon)}</span>
            </p>
          )}
          {county && (
            <p className="wm-panel-sub">
              {pin ? `${county.full}, ` : ""}
              {county.state} · FIPS <code>{county.fips}</code>
            </p>
          )}
        </div>
        <button className="wm-iconbtn" onClick={onClose} aria-label="Close details" title="Close">
          <CloseIcon />
          <span className="wm-iconbtn-text">Close</span>
        </button>
      </header>
      <div className="wm-panel-actions">
        {pin && (
          <button type="button" className="wm-textbtn wm-btn-icon" onClick={onSavePin} disabled={pinSaved} aria-pressed={pinSaved}>
            <StarIcon /> {pinSaved ? "Saved" : "Save pin"}
          </button>
        )}
        <button type="button" className="wm-textbtn wm-btn-icon" onClick={onShare}>
          <ShareIcon /> Share
        </button>
        {county && <ReportLink county={county} pin={pin} />}
        {pin && (
          <button type="button" className="wm-textbtn wm-btn-icon" onClick={onClearPin}>
            <TrashIcon /> Remove pin
          </button>
        )}
        {county && <EmbedAction county={county} />}
      </div>
      {message && (
        <p className="wm-panel-msg" role="status">
          {message}
        </p>
      )}
      {!county ? (
        <p className="wm-panel-note">This spot isn't inside a county this map covers (the 50 states and DC).</p>
      ) : layerIds.length > 0 ? (
        <ul className="wm-rows">
          {layerIds.map((id) => (
            <LayerRow
              key={id}
              id={id}
              county={county}
              manifest={manifest}
              data={layerData[id]}
              error={layerErrors[id]}
              active={id === activeId}
              scheme={scheme}
            />
          ))}
        </ul>
      ) : (
        <p className="wm-panel-note">This site has no layers turned on.</p>
      )}
      {county && showLicenses && <LicenseCard st={county.st} stateName={county.state} />}
      {county && <SponsorSlot county={county} activeId={activeId} />}
      {county && <CountyLinks county={county} links={links} />}
    </aside>
  );
}
