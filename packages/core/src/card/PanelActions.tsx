// "Embed" and "Print report" actions for the county details panel (next to Share).
// Both only build links to static pages on this site (embed.html, report.html).
import { useId, useRef, useState } from "react";
import type { CountyProps } from "../types";
import { CodeIcon, PrintIcon } from "../icons";
import { embedSnippet, reportUrl } from "./links";
import "./panel.css";

/** Toggle that shows the county's <iframe> snippet with a Copy button. */
export function EmbedAction({ county }: { county: CountyProps }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const snippet = embedSnippet(document.baseURI, county.fips, `${county.full}, ${county.st}`);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setMsg("Embed code copied.");
    } catch {
      area.current?.select();
      setMsg("Press Ctrl+C (or ⌘C) to copy.");
    }
  };

  return (
    <>
      <button
        type="button"
        className="wm-textbtn wm-btn-icon"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen((o) => !o);
          setMsg(null);
        }}
      >
        <CodeIcon /> Embed
      </button>
      {open && (
        <div id={id} className="wm-embed-box">
          <label htmlFor={`${id}-code`}>Put this county's card on your website:</label>
          <textarea id={`${id}-code`} ref={area} readOnly rows={4} value={snippet} onFocus={(e) => e.currentTarget.select()} />
          <div className="wm-embed-row">
            <button type="button" className="wm-textbtn" onClick={copy}>
              Copy code
            </button>
            <span role="status" className="wm-embed-msg">
              {msg}
            </span>
          </div>
        </div>
      )}
    </>
  );
}

/** Opens the one-page printable report for the county (or the pin) in a new tab. */
export function ReportLink({ county, pin }: { county: CountyProps; pin?: { lat: number; lon: number; label?: string } | null }) {
  const href = reportUrl(document.baseURI, pin ? { lat: pin.lat, lon: pin.lon, label: pin.label } : { county: county.fips });
  return (
    <a className="wm-textbtn wm-btn-icon wm-actionlink" href={href} target="_blank" rel="noopener">
      <PrintIcon /> Print report<span className="wm-visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}
