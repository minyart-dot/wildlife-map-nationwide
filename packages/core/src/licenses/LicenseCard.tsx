import { useEffect, useState } from "react";
import { loadLicenses, STATE_AGENCIES, type StateLicenses } from "@wildlife/layers";
import { formatDate } from "../layers/contract";
import "./licenses.css";

const need = (n: StateLicenses["hunting"], what: string) => {
  if (!n || n.required === null) return null;
  if (!n.required) return `${what} licence: not required for residents (see details)`;
  return `${what} licence: required${n.minAge ? ` from age ${n.minAge}` : ""}`;
};

/**
 * "Licences in <state>": quick, sourced summary of whether you need a hunting or fishing licence,
 * hunter education, key exemptions and where to buy. Every line links to the agency page it came
 * from. Hidden when the state has no entry yet.
 */
export function LicenseCard({ st, stateName }: { st: string; stateName: string }) {
  const [data, setData] = useState<StateLicenses | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    loadLicenses().then(
      (all) => live && setData(all[st] ?? null),
      () => live && setData(null)
    );
    return () => {
      live = false;
    };
  }, [st]);
  if (!data) return null;
  const agency = STATE_AGENCIES[st];
  const lines = [
    data.hunting && { label: need(data.hunting, "Hunting"), detail: data.hunting.summary, source: data.hunting.source },
    data.fishing && { label: need(data.fishing, "Fishing"), detail: data.fishing.summary, source: data.fishing.source },
    data.hunterEd && { label: "Hunter education", detail: data.hunterEd.summary, source: data.hunterEd.source },
    data.licenseYear && { label: "Licence year", detail: data.licenseYear.text, source: data.licenseYear.source },
  ].filter((l): l is { label: string | null; detail: string; source: string } => !!l);

  return (
    <section className="wm-lic" aria-labelledby={`wm-lic-${st}`}>
      <h3 id={`wm-lic-${st}`} className="wm-lic-title">
        Licences in {stateName}
      </h3>
      <ul className="wm-lic-list">
        {lines.map((l, i) => (
          <li key={i}>
            {l.label && <strong>{l.label}</strong>}
            <span className="wm-lic-detail">
              {l.detail}{" "}
              <a href={l.source} target="_blank" rel="noopener">
                Source
              </a>
            </span>
          </li>
        ))}
      </ul>
      {(data.exemptions.length > 0 || data.freeFishingDays) && (
        <details className="wm-lic-more">
          <summary>Exemptions and free fishing days</summary>
          <ul className="wm-lic-list">
            {data.exemptions.map((e, i) => (
              <li key={i}>
                <span className="wm-lic-detail">
                  {e.text}{" "}
                  <a href={e.source} target="_blank" rel="noopener">
                    Source
                  </a>
                </span>
              </li>
            ))}
            {data.freeFishingDays && (
              <li>
                <span className="wm-lic-detail">
                  <strong>Free fishing days:</strong> {data.freeFishingDays.text}{" "}
                  <a href={data.freeFishingDays.source} target="_blank" rel="noopener">
                    Source
                  </a>
                </span>
              </li>
            )}
          </ul>
        </details>
      )}
      <div className="wm-lic-actions">
        {data.buy && (
          <a className="wm-textbtn wm-lic-buy" href={data.buy.url} target="_blank" rel="noopener">
            Buy a licence online
            <span className="wm-visually-hidden"> from {data.agency || agency?.agency} (opens in a new tab)</span>
          </a>
        )}
        {agency?.regulations && (
          <a className="wm-textbtn" href={agency.regulations} target="_blank" rel="noopener">
            Hunting regulations
          </a>
        )}
      </div>
      <p className="wm-lic-note">
        From {data.agency}'s website, checked {formatDate(data.checked)}. Residents; rules change each licence year. Not legal advice: confirm with the agency.
      </p>
    </section>
  );
}
