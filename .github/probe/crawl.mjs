// Temporary research crawler (removed when done): saves the plain text of official state agency
// pages about licences / hunter education / fishing, so facts can be read with exact quotes.
import { mkdirSync, writeFileSync } from "node:fs";
const agencies = JSON.parse(await (await import("node:fs/promises")).readFile("packages/layers/src/state-agencies.json", "utf8"));
const UA = "wildlife-map-research (open data project; github.com/minyart-dot/wildlife-map-nationwide)";
const KEY = /licen|hunter-?ed|hunter education|education|fishing|buy|purchase|free-fishing|requirements|regulation/i;
const SKIP = /\.(jpg|png|gif|zip|docx?|xlsx?)$|facebook|twitter|instagram|youtube|mailto:|#$/i;
const MAX = 14;
const text = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<!--[\s\S]*?-->/gi, " ")
  .replace(/<(br|p|div|li|h[1-6]|tr|section|article)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&ndash;|&mdash;/g, "-")
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
async function get(url) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(25000) });
    const ct = r.headers.get("content-type") || "";
    if (!r.ok || !/html/.test(ct)) return { status: r.status, ct, final: r.url };
    return { status: r.status, ct, final: r.url, html: await r.text() };
  } catch (e) { return { status: 0, err: String(e) }; }
}
const only = process.argv.slice(2);
for (const [st, a] of Object.entries(agencies)) {
  if (only.length && !only.includes(st)) continue;
  const dir = `research/pages/${st}`; mkdirSync(dir, { recursive: true });
  const seen = new Set(); const queue = [a.home, a.regulations].filter(Boolean); let n = 0; const log = [];
  while (queue.length && n < MAX) {
    const url = queue.shift(); if (seen.has(url)) continue; seen.add(url);
    const r = await get(url); log.push(`${r.status} ${url}${r.final && r.final !== url ? " -> " + r.final : ""} ${r.err ?? ""}`);
    if (!r.html) continue;
    n++;
    const t = text(r.html).slice(0, 40000);
    writeFileSync(`${dir}/${String(n).padStart(2, "0")}.txt`, `URL: ${r.final}\n\n${t}\n`);
    const host = new URL(r.final).hostname.replace(/^www\./, "");
    for (const m of r.html.matchAll(/href="([^"]+)"[^>]*>([\s\S]{0,120}?)<\/a>/gi)) {
      let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), r.final); } catch { continue; }
      u.hash = "";
      const label = m[2].replace(/<[^>]+>/g, " ");
      if (SKIP.test(u.href) || seen.has(u.href)) continue;
      if (!u.hostname.replace(/^www\./, "").endsWith(host.split(".").slice(-2).join(".")) && !/\.gov$/.test(u.hostname)) continue;
      if (/\.pdf$/i.test(u.pathname)) { log.push(`PDF ${u.href} (${label.trim().slice(0, 60)})`); continue; }
      if (KEY.test(u.pathname) || KEY.test(label)) queue.push(u.href);
    }
    await new Promise((res) => setTimeout(res, 400));
  }
  writeFileSync(`${dir}/_log.txt`, log.join("\n") + "\n");
  console.log(st, n, "pages");
}
