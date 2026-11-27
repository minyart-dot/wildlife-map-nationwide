// Sponsor slots for the county details panel.
//
// Data: sites/<site>/sponsors.json (optional; scripts/site.mjs copies it to /sponsors.json and
// writes an empty list when a site has none). Schema: ./sponsors.schema.json. How to add one:
// README "Sponsors and affiliate links (how to add one)".
//
// Sponsors never change layer data: they are a separate, labelled card below the layer rows.
import { isCommentKey, isDay, isHttpsUrl, isObject, localDay, nonEmpty } from "./shared";

export interface Sponsor {
  id: string;
  name: string;
  tagline?: string;
  /** https only. Clicks go straight here: no redirect, no tracking added by us. */
  url: string;
  /** Short heading, e.g. "Hog control" -> "Hog control in this county". */
  category?: string;
  /** 5-digit county FIPS strings. Exactly one of counties / states. */
  counties?: string[];
  /** State postal codes, e.g. "TX". */
  states?: string[];
  /** Only show while one of these layers is the active layer. Omit = any layer. */
  layers?: string[];
  /** First and last day shown (inclusive, visitor's local date). */
  start: string;
  end: string;
  /** Path inside the site's public folder: "sponsors/<file>.svg|png". */
  logo?: string;
}

export interface SponsorsFile {
  sponsors: Sponsor[];
}

export interface SponsorMatch {
  sponsor: Sponsor;
  /** How the sponsor matched this county. */
  scope: "county" | "state";
}

export const SPONSOR_KEYS = ["id", "name", "tagline", "url", "category", "counties", "states", "layers", "start", "end", "logo"] as const;
export const LOGO_PATTERN = /^sponsors\/[A-Za-z0-9][A-Za-z0-9._-]*\.(svg|png)$/;

export interface SponsorCheckOptions {
  /** Every valid county FIPS. */
  counties?: Set<string>;
  /** Every valid state postal code. */
  states?: Set<string>;
  /** Layer ids a sponsor may target. */
  layers?: Set<string>;
  /** Returns true when the logo file exists in the site's public folder. */
  logoExists?: (path: string) => boolean;
}

/** Problems with one sponsor entry (empty = fine). The runtime uses this to skip bad entries. */
export function sponsorProblems(s: unknown, opts: SponsorCheckOptions = {}): string[] {
  if (!isObject(s)) return ["entry must be an object"];
  const out: string[] = [];
  for (const k of Object.keys(s)) if (!isCommentKey(k) && !(SPONSOR_KEYS as readonly string[]).includes(k)) out.push(`unknown field "${k}"`);
  if (typeof s.id !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(s.id)) out.push("id must be lowercase letters, digits, - or _");
  if (!nonEmpty(s.name, 60)) out.push("name is required (max 60 characters)");
  if (s.tagline !== undefined && !nonEmpty(s.tagline, 140)) out.push("tagline must be text (max 140 characters)");
  if (s.category !== undefined && !nonEmpty(s.category, 40)) out.push("category must be text (max 40 characters)");
  if (!isHttpsUrl(s.url)) out.push("url must be a full https:// link");
  const hasC = s.counties !== undefined;
  const hasS = s.states !== undefined;
  if (hasC === hasS) out.push('give exactly one of "counties" or "states"');
  if (hasC) {
    if (!Array.isArray(s.counties) || s.counties.length === 0) out.push("counties must be a non-empty list");
    else
      for (const f of s.counties) {
        if (typeof f !== "string" || !/^\d{5}$/.test(f)) out.push(`county "${String(f)}" must be a 5-digit FIPS string`);
        else if (opts.counties && !opts.counties.has(f)) out.push(`county "${f}" is not a current county FIPS`);
      }
  }
  if (hasS) {
    if (!Array.isArray(s.states) || s.states.length === 0) out.push("states must be a non-empty list");
    else
      for (const st of s.states) {
        if (typeof st !== "string" || !/^[A-Z]{2}$/.test(st)) out.push(`state "${String(st)}" must be a 2-letter code like "TX"`);
        else if (opts.states && !opts.states.has(st)) out.push(`state "${st}" is not one of the 50 states + DC`);
      }
  }
  if (s.layers !== undefined) {
    if (!Array.isArray(s.layers) || s.layers.length === 0) out.push("layers must be a non-empty list (or leave it out)");
    else
      for (const l of s.layers) {
        if (typeof l !== "string") out.push("layers must be layer ids");
        else if (opts.layers && !opts.layers.has(l)) out.push(`layer "${l}" is not a known layer id`);
      }
  }
  if (!isDay(s.start)) out.push("start must be a date YYYY-MM-DD");
  if (!isDay(s.end)) out.push("end must be a date YYYY-MM-DD");
  if (isDay(s.start) && isDay(s.end) && s.start > s.end) out.push("start is after end");
  if (s.logo !== undefined) {
    if (typeof s.logo !== "string" || !LOGO_PATTERN.test(s.logo)) out.push('logo must look like "sponsors/<file>.svg" or ".png"');
    else if (opts.logoExists && !opts.logoExists(s.logo)) out.push(`logo file public/${s.logo} not found`);
  }
  return out;
}

/** Problems with a whole sponsors.json (empty = fine). */
export function validateSponsorsFile(json: unknown, opts: SponsorCheckOptions = {}): string[] {
  if (!isObject(json)) return ["file must be a JSON object"];
  const out: string[] = [];
  for (const k of Object.keys(json)) if (!isCommentKey(k) && k !== "sponsors") out.push(`unknown top-level field "${k}"`);
  if (!Array.isArray(json.sponsors)) return [...out, '"sponsors" must be a list (use [] for none)'];
  const seen = new Set<string>();
  json.sponsors.forEach((s, i) => {
    const label = isObject(s) && typeof s.id === "string" ? s.id : `#${i + 1}`;
    for (const p of sponsorProblems(s, opts)) out.push(`sponsor ${label}: ${p}`);
    if (isObject(s) && typeof s.id === "string") {
      if (seen.has(s.id)) out.push(`sponsor ${s.id}: duplicate id`);
      seen.add(s.id);
    }
  });
  return out;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The one sponsor to show for a county, or null. Deterministic:
 *  1. only well-formed entries whose start..end window includes the visitor's local day, that
 *     cover this county (by FIPS) or its state, and whose `layers` (if any) include the active layer;
 *  2. a county match beats a state match;
 *  3. an entry that targets the active layer beats one for every layer;
 *  4. earlier start date wins (first booked), then id (alphabetical).
 */
export function pickSponsor(file: unknown, where: { fips: string; st: string; layer?: string | null }, now: Date): SponsorMatch | null {
  if (!isObject(file) || !Array.isArray(file.sponsors)) return null;
  const today = localDay(now);
  const found: { m: SponsorMatch; area: number; layer: number }[] = [];
  for (const raw of file.sponsors) {
    if (sponsorProblems(raw).length > 0) continue;
    const s = raw as Sponsor;
    if (today < s.start || today > s.end) continue;
    if (s.layers && !(where.layer && s.layers.includes(where.layer))) continue;
    const scope = s.counties?.includes(where.fips) ? "county" : s.states?.includes(where.st) ? "state" : null;
    if (!scope) continue;
    found.push({ m: { sponsor: s, scope }, area: scope === "county" ? 0 : 1, layer: s.layers ? 0 : 1 });
  }
  found.sort((a, b) => a.area - b.area || a.layer - b.layer || cmp(a.m.sponsor.start, b.m.sponsor.start) || cmp(a.m.sponsor.id, b.m.sponsor.id));
  return found[0]?.m ?? null;
}

let sponsorsPromise: Promise<unknown> | null = null;

/**
 * Fetch /sponsors.json once (a small static file on the same origin). Any failure (missing, not
 * JSON, offline) resolves to an empty list: no slot is shown and nothing is logged.
 */
export function loadSponsors(): Promise<unknown> {
  if (!sponsorsPromise) {
    sponsorsPromise = fetch(new URL("sponsors.json", document.baseURI))
      .then((r) => (r.ok ? r.json() : { sponsors: [] }))
      .catch(() => ({ sponsors: [] }));
  }
  return sponsorsPromise;
}
