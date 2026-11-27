#!/usr/bin/env node
// Turn verified research output into packages/layers/src/state-licenses.json (what the site shows).
//   node scripts/publish-licenses.mjs <verified.json>
// Rules (on top of scripts/verify-licenses.mjs, which must pass first):
//  - hunting/fishing lines only when the page states required yes/no (required !== null);
//  - drop any summary/text that describes the research instead of the rule;
//  - drop internal fields (why, wantUrls, note); keep agency + checked date;
//  - a state with nothing left is left out (the card stays hidden for it).
import { readFileSync, writeFileSync } from "node:fs";

const META = /saved (page|text|file)|the page(s)? (do|does) not|not (stated|say|given|listed)|fee table|only stated|research|unclear|appears only|link text|no page/i;
const clean = (f) => (f && !META.test(`${f.summary ?? ""} ${f.text ?? ""}`) ? f : null);
const pick = (f, keys) => (f ? Object.fromEntries(keys.filter((k) => f[k] !== undefined).map((k) => [k, f[k]])) : null);

const src = JSON.parse(readFileSync(process.argv[2], "utf8"));
const out = {};
let dropped = 0;
for (const [st, s] of Object.entries(src)) {
  const need = (n) => (n && n.required !== null && clean(n) ? pick(n, ["required", "minAge", "summary", "source", "quote"]) : (n && dropped++, null));
  const e = {
    agency: s.agency,
    licenseYear: pick(clean(s.licenseYear), ["text", "source", "quote"]),
    hunting: need(s.hunting),
    fishing: need(s.fishing),
    hunterEd: pick(clean(s.hunterEd), ["summary", "source", "quote"]),
    exemptions: (s.exemptions ?? []).map(clean).filter(Boolean).map((x) => pick(x, ["text", "source", "quote"])),
    freeFishingDays: pick(clean(s.freeFishingDays), ["text", "source", "quote"]),
    buy: s.buy?.url ? { url: s.buy.url, source: s.buy.source ?? s.buy.url } : null,
    checked: s.checked,
  };
  const has = e.hunting || e.fishing || e.hunterEd || e.exemptions.length || e.freeFishingDays;
  if (has) out[st] = e;
}
const path = "packages/layers/src/state-licenses.json";
const file = JSON.parse(readFileSync(path, "utf8"));
file.states = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(path, JSON.stringify(file, null, 2) + "\n");
console.log(`Published ${Object.keys(out).length} states (${dropped} hunting/fishing lines without a clear yes/no left out).`);
