import { useEffect, useRef } from "react";
import type { CountyProps } from "./types";
import { CloseIcon } from "./icons";

export interface CountyPanelProps {
  county: CountyProps;
  onClose: () => void;
}

/** Details panel: bottom sheet on phones, side panel on desktop. Layer rows arrive in Phase 2. */
export function CountyPanel({ county, onClose }: CountyPanelProps) {
  const closeBtn = useRef<HTMLButtonElement>(null);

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
          <h2 id="wm-panel-title">{county.full || county.name}</h2>
          <p className="wm-panel-sub">{county.state}</p>
        </div>
        <button ref={closeBtn} className="wm-iconbtn" onClick={onClose} aria-label="Close details" title="Close">
          <CloseIcon />
          <span className="wm-iconbtn-text">Close</span>
        </button>
      </header>
      <dl className="wm-facts">
        <div>
          <dt>County FIPS</dt>
          <dd>
            <code>{county.fips}</code>
          </dd>
        </div>
        <div>
          <dt>State</dt>
          <dd>
            {county.state} ({county.st})
          </dd>
        </div>
      </dl>
      <p className="wm-panel-note">Wildlife, pest and risk layers will be listed here.</p>
    </aside>
  );
}
