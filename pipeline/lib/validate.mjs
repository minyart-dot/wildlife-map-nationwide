// Validate a layer object against the shared layer contract (see CLAUDE.md / README).
import { BY_FIPS } from "./counties.mjs";

export const CONFIDENCE = ["official", "regional", "state"];
export const REFRESH = ["daily", "weekly", "monthly", "quarterly", "annual"];
export const GROUPS = ["Wildlife", "Pests and disease", "Land, rules and risk"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PARTIAL_DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const COLOR = /^(#[0-9a-fA-F]{6}|neutral)$/;

/**
 * @returns {string[]} list of problems (empty = valid)
 */
export function validateLayer(layer) {
  const errs = [];
  const req = (cond, msg) => cond || errs.push(msg);

  req(/^[a-z][a-z0-9_]*$/.test(layer.id ?? ""), `id must be snake_case, got ${layer.id}`);
  req(typeof layer.title === "string" && layer.title.length > 0, "title is required");
  req(GROUPS.includes(layer.group), `group must be one of ${GROUPS.join(" | ")}`);
  req(DATE.test(layer.asOf ?? ""), `asOf must be YYYY-MM-DD, got ${layer.asOf}`);
  req(REFRESH.includes(layer.refresh), `refresh must be one of ${REFRESH.join(" | ")}`);

  const cats = Array.isArray(layer.categories) ? layer.categories : [];
  req(cats.length > 0, "categories must be a non-empty array");
  const codes = new Set();
  for (const c of cats) {
    req(typeof c.code === "string" && c.code.length > 0, `category code missing: ${JSON.stringify(c)}`);
    req(!codes.has(c.code), `duplicate category code ${c.code}`);
    codes.add(c.code);
    req(typeof c.label === "string" && c.label.length > 0, `category ${c.code} needs a label`);
    req(COLOR.test(c.color ?? ""), `category ${c.code} color must be #RRGGBB or "neutral"`);
    req(c.pattern === undefined || c.pattern === "hatch", `category ${c.code} pattern must be "hatch" if set`);
  }

  const sources = layer.sources ?? {};
  for (const [key, s] of Object.entries(sources)) {
    req(typeof s.title === "string" && s.title.length > 0, `source ${key} needs a title`);
    req(/^https:\/\//.test(s.url ?? ""), `source ${key} needs an https url`);
    req(DATE.test(s.retrieved ?? ""), `source ${key} retrieved must be YYYY-MM-DD`);
  }

  const counties = layer.counties ?? {};
  for (const [fips, r] of Object.entries(counties)) {
    if (!BY_FIPS.has(fips)) {
      errs.push(`unknown FIPS ${fips}`);
      continue;
    }
    req(codes.has(r.code), `${fips}: code "${r.code}" is not a defined category`);
    req(CONFIDENCE.includes(r.confidence), `${fips}: confidence must be ${CONFIDENCE.join(" | ")}`);
    req(r.source in sources, `${fips}: source "${r.source}" is not in sources`);
    req(DATE.test(r.updated ?? ""), `${fips}: updated must be YYYY-MM-DD`);
    req(r.note === undefined || typeof r.note === "string", `${fips}: note must be a string`);
  }

  for (const [i, p] of (layer.points ?? []).entries()) {
    req(typeof p.lat === "number" && p.lat > 17 && p.lat < 72, `point ${i}: lat out of range`);
    req(typeof p.lon === "number" && p.lon > -180 && p.lon < -64, `point ${i}: lon out of range`);
    req(typeof p.label === "string" && p.label.length > 0, `point ${i}: label required`);
    req(PARTIAL_DATE.test(p.date ?? ""), `point ${i}: date must be YYYY, YYYY-MM or YYYY-MM-DD`);
    req(typeof p.confirmed === "boolean", `point ${i}: confirmed must be true/false`);
    req(p.approx === true, `point ${i}: news-report points must be marked approx: true`);
    req(p.source in sources, `point ${i}: source "${p.source}" is not in sources`);
  }

  // Every source should be used (catches typos in source keys).
  const used = new Set([...Object.values(counties).map((r) => r.source), ...(layer.points ?? []).map((p) => p.source)]);
  for (const key of Object.keys(sources)) req(used.has(key), `source ${key} is never used`);

  return errs;
}

/**
 * Compare with the previously published version. Returns a summary and whether the change is
 * large enough to need a human look (fraction of counties added, removed or changed).
 */
export function diffLayer(prev, next, threshold = 0.1) {
  const a = prev?.counties ?? {};
  const b = next.counties ?? {};
  const added = [], removed = [], changed = [];
  for (const f of Object.keys(b)) {
    if (!(f in a)) added.push(f);
    else if (a[f].code !== b[f].code || a[f].confidence !== b[f].confidence) changed.push(f);
  }
  for (const f of Object.keys(a)) if (!(f in b)) removed.push(f);
  const base = Math.max(Object.keys(a).length, 1);
  const fraction = prev ? (added.length + removed.length + changed.length) / base : 0;
  return { added, removed, changed, fraction, flagged: prev ? fraction > threshold : false };
}
