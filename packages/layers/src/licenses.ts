// Hunting and fishing licence basics per state (state-licenses.json). Every fact is sourced
// from the state agency's own site with a quote and a checked date; null = not confirmed.
export interface SourcedFact {
  text?: string;
  summary?: string;
  source: string;
  quote?: string;
}
export interface LicenseNeed extends SourcedFact {
  required: boolean | null;
  minAge: number | null;
  summary: string;
}
export interface StateLicenses {
  agency: string;
  licenseYear: (SourcedFact & { text: string }) | null;
  hunting: LicenseNeed | null;
  fishing: LicenseNeed | null;
  hunterEd: (SourcedFact & { summary: string }) | null;
  exemptions: (SourcedFact & { text: string })[];
  freeFishingDays: (SourcedFact & { text: string }) | null;
  buy: { url: string; source: string } | null;
  checked: string;
  note?: string | null;
}

let cache: Promise<Record<string, StateLicenses>> | null = null;
/** Lazy: the file is only fetched the first time a panel needs it. */
export function loadLicenses(): Promise<Record<string, StateLicenses>> {
  cache ??= import("./state-licenses.json").then((m) => (m.default as { states: Record<string, StateLicenses> }).states);
  return cache;
}
