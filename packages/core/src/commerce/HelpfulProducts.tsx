import { useEffect, useId, useState } from "react";
import { loadProducts } from "@wildlife/layers";
import { productsFor } from "./products";
import "./commerce.css";

let productsPromise: Promise<unknown> | null = null;
const getProducts = () => (productsPromise ??= loadProducts().catch(() => null));

/**
 * "Helpful products" (affiliate links) for one layer, with the disclosure beside them. Shown under
 * the active layer's row only; renders nothing when that layer has no products.
 */
export function HelpfulProducts({ layerId }: { layerId: string }) {
  const [file, setFile] = useState<unknown>(null);
  const titleId = useId();
  useEffect(() => {
    let live = true;
    getProducts().then((f) => live && setFile(f));
    return () => {
      live = false;
    };
  }, []);
  const found = productsFor(file, layerId);
  if (!found) return null;
  return (
    <div className="wm-products" role="group" aria-labelledby={titleId}>
      <p className="wm-products-head">
        <span id={titleId} className="wm-products-title">
          Helpful products
        </span>
        <span className="wm-products-tag">Affiliate links</span>
      </p>
      <p className="wm-products-disclosure">{found.disclosure}</p>
      <ul className="wm-products-list">
        {found.items.map((p) => (
          <li key={p.url}>
            <a href={p.url} target="_blank" rel="sponsored noopener">
              {p.name}
              <span className="wm-visually-hidden"> (affiliate link, opens in a new tab)</span>
            </a>
            {p.note && <span className="wm-products-note">{p.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
