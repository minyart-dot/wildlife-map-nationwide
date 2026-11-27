#!/usr/bin/env node
// Check licence facts against saved official page text before publishing.
//   node scripts/verify-licenses.mjs <facts.json> [researchDir[,dir2...]=research/pages] [--write <out.json>]
// Every fact must cite a source URL whose saved page (line 1 "URL: ...") contains the quote
// verbatim (whitespace-insensitive). Facts that fail are dropped (set null / removed) and
// reported; --write saves the cleaned result. Exit 1 if anything failed.
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const [factsPath, dirArg, ...rest] = process.argv.slice(2);
const dir = dirArg && !dirArg.startsWith("--") ? dirArg : "research/pages";
const outPath = rest.includes("--write") ? rest[rest.indexOf("--write") + 1] : dirArg === "--write" ? rest[0] : null;
const norm = (s) => String(s ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim().toLowerCase();

// url -> normalized page text
const pages = new Map();
for (const d of dir.split(",")) for (const st of existsSync(d) ? readdirSync(d) : []) {
  for (const f of readdirSync(join(d, st)).filter((f) => /^\d+\.txt$/.test(f))) {
    const t = readFileSync(join(d, st, f), "utf8");
    const url = t.split("\n")[0].replace(/^URL:\s*/, "").trim();
    pages.set(url, (pages.get(url) ?? "") + " " + norm(t));
  }
}

const facts = JSON.parse(readFileSync(factsPath, "utf8"));
const problems = [];
const ok = (st, field, f) => {
  if (!f) return true;
  if (!/^https:\/\//.test(f.source ?? "")) return problems.push(`${st}.${field}: source is not https: ${f.source}`), false;
  const page = pages.get(f.source);
  if (!page) return problems.push(`${st}.${field}: no saved page for ${f.source}`), false;
  if (!f.quote || !page.includes(norm(f.quote))) return problems.push(`${st}.${field}: quote not found on ${f.source}: "${String(f.quote).slice(0, 80)}"`), false;
  return true;
};
for (const [st, s] of Object.entries(facts)) {
  for (const field of ["licenseYear", "hunting", "fishing", "hunterEd", "freeFishingDays"]) if (!ok(st, field, s[field])) s[field] = null;
  s.exemptions = (s.exemptions ?? []).filter((e, i) => ok(st, `exemptions[${i}]`, e));
  if (s.buy && !/^https:\/\//.test(s.buy.url ?? "")) (problems.push(`${st}.buy: not https`), (s.buy = null));
}
console.log(problems.length ? problems.join("\n") : "All quotes verified.");
if (outPath) writeFileSync(outPath, JSON.stringify(facts, null, 2) + "\n");
process.exit(problems.length ? 1 : 0);
