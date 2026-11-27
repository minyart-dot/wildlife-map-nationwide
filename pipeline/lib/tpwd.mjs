// Texas Parks and Wildlife Department (TPWD) Outdoor Annual: county hunting-season pages.
//
// One page per county, e.g. https://tpwd.texas.gov/regulations/outdoor-annual/regs/counties/bexar
// After the header line "2026-2027 Hunting Seasons County Seat: San Antonio" the page lists one
// block per species ("White-tailed Deer", "+", "Species Info", ...). Inside a block:
//   zone lines ("North Zone", optionally followed by a boundary line inside a split county),
//   turkey sections ("Fall" / "Spring", each followed by its zone or area line),
//   "Bag Limit" / "Daily Bag Limit" + the limit text,
//   season labels ("Archery Only", "General Season", "Youth-Only", ...) + date lines,
//   and notes (a heading line + a text line, e.g. "Note" / "There is no season east of IH 35.").
//
// fetchCounties() downloads every Texas county page once per process, so the tx_deer, tx_turkey
// and tx_dove layers share one download (pipeline/fetch.mjs imports all layers in one process).
// snapshotFor() keeps only one species' block lines, which is what each layer stores in raw/.
import { countiesInState } from "./counties.mjs";
import { download, saveRaw, today } from "./raw.mjs";

export const PAGE_BASE = "https://tpwd.texas.gov/regulations/outdoor-annual/regs/counties/";
export const COUNTY_LISTING = "https://tpwd.texas.gov/regulations/outdoor-annual/hunting/seasons/county-listing/";

/** County page slug: lowercase, periods/apostrophes removed, spaces → hyphens ("La Salle" → "la-salle"). */
export const slugFor = (name) => name.toLowerCase().replace(/[.']/g, "").replace(/\s+/g, "-");

// Slugs TPWD uses that don't follow the rule (tried after the rule's slug).
const SLUG_FALLBACKS = { "La Salle": ["lasalle"] };

/** Page HTML → text, one block element per line (same rules as the research crawl of 2026-11-27). */
export function textOf(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, " ")
    .replace(/<(br|p|div|li|h[1-6]|tr|dt|dd|section)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&ndash;|&#8211;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

let memo = null;

/**
 * Download every Texas county page (about 2 requests a second). Memoized per process.
 * @returns {Promise<Map<string, {url: string, text: string}>>} fips → page text
 */
export function fetchCounties({ delayMs = 500 } = {}) {
  memo ??= (async () => {
    const pages = new Map();
    const missing = [];
    for (const c of countiesInState("TX")) {
      let got = null;
      for (const slug of [slugFor(c.name), ...(SLUG_FALLBACKS[c.name] ?? [])]) {
        const url = PAGE_BASE + slug;
        try {
          const text = textOf((await download(url, { tries: 2 })).toString("utf8"));
          if (/\d{4}-\d{4} Hunting Seasons/.test(text)) got = { url, text };
        } catch {
          // 404 or network error: try the next slug, then record the county as missing.
        }
        await new Promise((r) => setTimeout(r, delayMs));
        if (got) break;
      }
      if (got) pages.set(c.fips, got);
      else missing.push(`${c.fips} ${c.name}`);
    }
    if (missing.length) console.warn(`TPWD: no page for ${missing.length} county(ies): ${missing.join(", ")}`);
    if (pages.size < 250) throw new Error(`TPWD: only ${pages.size} county pages downloaded; refusing to build a partial snapshot`);
    return pages;
  })();
  return memo;
}

const HEADER = /(\d{4})-(\d{4}) Hunting Seasons\s+County Seat:\s*(.*)/;

/** Trimmed, non-empty lines. */
const linesOf = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);

/** Split a county page into species blocks: { "White-tailed Deer": [lines...] } (lines verbatim, trimmed). */
export function speciesBlocks(text) {
  const lines = linesOf(text);
  const blocks = {};
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i + 1] === "+" && lines[i + 2] === "Species Info") {
      cur = lines[i];
      blocks[cur] = [];
      i += 2;
      continue;
    }
    if (/^(∧ )?Back to Top$/.test(lines[i])) cur = null;
    else if (cur) blocks[cur].push(lines[i]);
  }
  return blocks;
}

const MONTH = "(?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)\\.?";
// "Oct. 3 - Nov. 6, 2026", "Nov. 7, 2026 - Jan. 3, 2027", "Jan. 4 - 17, 2027", "Nov. 26, 2026"
const DATE = new RegExp(`^${MONTH} \\d{1,2}(, \\d{4})?( ?[-–] ?(${MONTH} )?\\d{1,2}, \\d{4})?$`);
const BAG = /^(Daily )?Bag Limit$/;
const SECTION = /^(Fall|Spring)$/;
const ZONE = /^((North|South|East|West|Central)( Central)? Zone|Zone [A-Z]|Statewide|.+ Counties)$/;

// Link lines that stand alone (no text line follows).
const LONE = /^(Report online|Zone Map|Learn More .*)$/;

export const isDate = (l) => DATE.test(l);

/**
 * Parse one species block (the lines after "Species Info") into zones and sections.
 * @returns {{ notes: string[], zones: { zone: string, boundary?: string, sections: { name?: string, bag?: string, seasons: { label: string, dates: string[], bag?: string, notes?: string[] }[], notes: string[] }[] }[] }}
 */
export function parseSpecies(lines) {
  lines = lines.map((l) => l.trim()).filter(Boolean);
  const out = { notes: [], zones: [] };
  let zone = null, section = null, season = null;

  const isSeasonAt = (i) => {
    const l = lines[i], n = lines[i + 1], n2 = lines[i + 2];
    if (l === undefined || isDate(l) || BAG.test(l) || SECTION.test(l)) return false;
    if (n !== undefined && isDate(n)) return true;
    // "Youth-Only" / "Early Youth-Only Season" / date: a sub-label that repeats the label.
    return n !== undefined && n2 !== undefined && isDate(n2) && n.toLowerCase().includes(l.toLowerCase());
  };
  const structuralAt = (i) => {
    const l = lines[i];
    return l === undefined || isDate(l) || BAG.test(l) || SECTION.test(l) || ZONE.test(l) || l === "Zone Map" || isSeasonAt(i);
  };
  const openZone = (name, boundary, sectionName) => {
    zone = out.zones.find((z) => z.zone === name && z.boundary === boundary);
    if (!zone) {
      zone = { zone: name, ...(boundary ? { boundary } : {}), sections: [] };
      out.zones.push(zone);
    }
    section = { ...(sectionName ? { name: sectionName } : {}), seasons: [], notes: [] };
    zone.sections.push(section);
    season = null;
  };
  // Zone / area line at i (and an optional boundary line after it). Returns the next index.
  const readZone = (i, sectionName) => {
    const name = lines[i];
    let boundary;
    if (!structuralAt(i + 1)) boundary = lines[++i];
    openZone(name, boundary, sectionName);
    return i + 1;
  };

  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    if (SECTION.test(l)) {
      i = BAG.test(lines[i + 1] ?? "") ? (openZone("", undefined, l), i + 1) : readZone(i + 1, l);
      continue;
    }
    // A zone line, or an area line right before a bag limit ("East of IH 35" / "Bag Limit"), unless
    // it is itself the text of a bag limit (TPWD sometimes repeats a "Bag Limit" pair).
    if (ZONE.test(l) || (BAG.test(lines[i + 1] ?? "") && !BAG.test(lines[i - 1] ?? "") && !isSeasonAt(i) && !isDate(l))) {
      i = readZone(i, undefined);
      continue;
    }
    if (l === "Zone Map") {
      i++;
      continue;
    }
    if (!section) {
      // Before any zone: species-wide lines such as "Archery Endorsement Required for Archery Hunting".
      if (!isSeasonAt(i) && !BAG.test(l)) {
        out.notes.push(l);
        i++;
        continue;
      }
      openZone("", undefined, undefined); // a block with no zone line
    }
    if (BAG.test(l)) {
      const text = lines[i + 1];
      if (text !== undefined && !structuralAt(i + 1)) {
        if (season) season.bag ??= text;
        else section.bag ??= text; // TPWD sometimes repeats the same "Bag Limit" pair
        i += 2;
      } else i++;
      continue;
    }
    if (isSeasonAt(i)) {
      season = { label: l, dates: [] };
      section.seasons.push(season);
      i++;
      while (i < lines.length) {
        if (isDate(lines[i])) season.dates.push(lines[i++]);
        else if (lines[i].toLowerCase().includes(l.toLowerCase()) && isDate(lines[i + 1] ?? "")) i++; // sub-label
        else break;
      }
      continue;
    }
    if (isDate(l)) {
      (season ?? { dates: [] }).dates.push(l);
      i++;
      continue;
    }
    // A note: heading + one text line (or a lone line: a link, or when the next line is structural).
    const lone = LONE.test(l) || structuralAt(i + 1);
    const note = lone ? l : `${l}: ${lines[i + 1]}`;
    i += lone ? 1 : 2;
    if (season) (season.notes ??= []).push(note);
    else section.notes.push(note);
  }
  // A season's own "Daily Bag Limit" (dove) stands for the section when none came before the seasons.
  for (const z of out.zones) for (const s of z.sections) if (!s.bag && s.seasons[0]?.bag) s.bag = s.seasons[0].bag;
  return out;
}

/** Parse a whole county page (text form). */
export function parseCountyPage(text) {
  const h = HEADER.exec(text);
  if (!h) throw new Error("TPWD page format changed: season header not found");
  const species = {};
  for (const [name, lines] of Object.entries(speciesBlocks(text))) species[name] = parseSpecies(lines);
  return { seasonYear: `${h[1]}-${h[2]}`, countySeat: h[3].replace(/\s*Print this Page.*$/, "").trim(), species };
}

/**
 * The raw snapshot one layer stores: that species' block lines per county, verbatim.
 * A county whose page has no block for the species gets []; a county with no page is left out.
 * @param {string} species e.g. "White-tailed Deer"
 * @param {Map<string, {text: string}>} pages
 */
export function snapshotFor(species, pages) {
  const years = new Set();
  const counties = {};
  for (const fips of [...pages.keys()].sort()) {
    const text = pages.get(fips).text;
    const h = HEADER.exec(text);
    if (!h) throw new Error(`TPWD page for ${fips}: season header not found`);
    years.add(`${h[1]}-${h[2]}`);
    counties[fips] = speciesBlocks(text)[species] ?? [];
  }
  if (years.size !== 1) throw new Error(`TPWD pages show more than one season year: ${[...years].join(", ")}`);
  return { seasonYear: [...years][0], counties };
}

/**
 * fetchSource() for a TPWD layer: shared download, then save this species' snapshot under the
 * layer's own id (pipeline/raw/<id>/). Unchanged snapshots are skipped by hash.
 */
export async function saveSnapshot(id, species, pages) {
  const snap = snapshotFor(species, pages ?? (await fetchCounties()));
  return saveRaw(id, Buffer.from(JSON.stringify(snap) + "\n"), {
    ext: "json",
    url: `${PAGE_BASE}<county>`,
    keep: 26,
    meta: { retrieved: today(), seasonYear: snap.seasonYear, pages: Object.keys(snap.counties).length },
  });
}

// ---- note helpers shared by the three layers ----

/** "Oct. 3 - Nov. 6, 2026" → "Oct. 3 – Nov. 6, 2026" */
export const dash = (d) => d.replace(/\s*[-–]\s*/g, " – ");

/** "4 turkeys. Gobblers or Bearded Hens." → "4 turkeys, gobblers or bearded hens" */
export const tidy = (s) =>
  s
    .trim()
    .replace(/\.$/, "")
    .replace(/\.\s+(.*)$/, (_, rest) => `, ${rest.toLowerCase()}`);

/** "Archery Only Oct. 3 – Nov. 6, 2026" (several date ranges joined with "; "). */
export const seasonText = (label, dates) => `${label} ${dates.map(dash).join("; ")}`.trim();

export const SOURCE_KEY = "tpwd-oa-county";
/** "2026-2027" → { long: "2026–2027", short: "2026–27" } */
export const regYear = (seasonYear) => {
  const [a, b] = seasonYear.split("-");
  return { long: `${a}–${b}`, short: `${a}–${b.slice(2)}` };
};

export const sourceEntry = (seasonYear, retrieved) => ({
  title: `Texas Parks and Wildlife Department, Outdoor Annual: hunting seasons by county, ${regYear(seasonYear).long}`,
  url: COUNTY_LISTING,
  retrieved,
});
