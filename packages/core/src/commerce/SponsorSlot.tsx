import { useEffect, useState } from "react";
import type { CountyProps } from "../types";
import { loadSponsors, pickSponsor } from "./sponsors";
import "./commerce.css";

/** Loads /sponsors.json once; null until it arrives (or forever, if it can't). */
function useSponsorsFile(): unknown {
  const [file, setFile] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    loadSponsors().then((f) => live && setFile(f));
    return () => {
      live = false;
    };
  }, []);
  return file;
}

/**
 * One clearly labelled sponsor card for the county, below the layer rows. Renders nothing when no
 * sponsor matches. Never reads or changes layer data.
 */
export function SponsorSlot({ county, activeId }: { county: CountyProps; activeId: string | null }) {
  const file = useSponsorsFile();
  const match = pickSponsor(file, { fips: county.fips, st: county.st, layer: activeId }, new Date());
  if (!match) return null;
  const { sponsor: s, scope } = match;
  const where = scope === "county" ? "this county" : county.state;
  const heading = s.category ? `${s.category} in ${where}` : `Sponsor for ${where}`;
  return (
    <section className="wm-sponsor" aria-labelledby="wm-sponsor-title">
      <p className="wm-sponsor-label">Sponsored</p>
      <h3 id="wm-sponsor-title" className="wm-sponsor-title">
        {heading}
      </h3>
      <div className="wm-sponsor-body">
        {s.logo && <img className="wm-sponsor-logo" src={s.logo} alt={`${s.name} logo`} width={48} height={48} loading="lazy" decoding="async" />}
        <div className="wm-sponsor-text">
          <p className="wm-sponsor-name">{s.name}</p>
          {s.tagline && <p className="wm-sponsor-tagline">{s.tagline}</p>}
        </div>
      </div>
      <a className="wm-sponsor-link" href={s.url} target="_blank" rel="sponsored noopener">
        Visit {s.name}
        <span className="wm-visually-hidden"> (sponsor, opens in a new tab)</span>
      </a>
      <p className="wm-sponsor-note">Sponsors never affect the map data.</p>
    </section>
  );
}
