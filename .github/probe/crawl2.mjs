// Temporary research crawler, round 2 (removed when done): targeted at licence facts. Follows the
// links whose LABEL or path matches what we need (priority queue), saves page text plus a
// "LINKS" section (label -> absolute URL) so buy/exemption pages can be cited.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
const agencies = JSON.parse(readFileSync("packages/layers/src/state-agencies.json", "utf8"));
const EXTRA = { PA: ["https://www.fishandboat.com/Fish/Pages/default.aspx", "https://www.fishandboat.com/Fish/FishingLicenses/Pages/default.aspx"] };
const UA = "wildlife-map-research (open data project; github.com/minyart-dot/wildlife-map-nationwide)";
const PRI = [
  [/who needs|do i need|license requirement|licence requirement|requirements|exempt|exemption|without a license/i, 10],
  [/free fishing|fish free|free fish/i, 9],
  [/hunter ed|hunter education|hunter safety|apprentice|mentor/i, 8],
  [/buy|purchase|get (a|your) license|online license|license sales|go outdoors|licensing system/i, 8],
  [/licen[cs]e|permit/i, 6],
  [/fishing regulation|hunting regulation|regulations/i, 3],
];
const score = (s) => PRI.reduce((m, [re, w]) => (re.test(s) ? Math.max(m, w) : m), 0);
const SKIP = /\.(jpg|jpeg|png|gif|zip|docx?|xlsx?|mp4|svg)(\?|$)|facebook|twitter|instagram|youtube|linkedin|mailto:|tel:|javascript:/i;
const MAX = 22;
const text = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<!--[\s\S]*?-->/gi, " ")
  .replace(/<(br|p|div|li|h[1-6]|tr|section|article|dt|dd)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;|&#8217;/g, "'").replace(/&quot;|&ldquo;|&rdquo;|&#8220;|&#8221;/g, '"').replace(/&ndash;|&#8211;/g, "-").replace(/&mdash;|&#8212;/g, "-")
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
async function get(url) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(25000) });
    const ct = r.headers.get("content-type") || "";
    if (!r.ok || !/html/.test(ct)) return { status: r.status, final: r.url };
    return { status: r.status, final: r.url, html: await r.text() };
  } catch (e) { return { status: 0, err: String(e) }; }
}
const root2 = (h) => h.replace(/^www\./, "").split(".").slice(-2).join(".");
for (const [st, a] of Object.entries(agencies)) {
  const prev = existsSync(`research/pages/${st}`) ? readdirSync(`research/pages/${st}`).filter((f) => /^\d+\.txt$/.test(f)).map((f) => readFileSync(`research/pages/${st}/${f}`, "utf8").split("\n")[0].replace("URL: ", "").trim()) : [];
  const dir = `research/pages2/${st}`; mkdirSync(dir, { recursive: true });
  const domains = new Set([a.home, a.regulations, ...(EXTRA[st] ?? [])].filter(Boolean).map((u) => root2(new URL(u).hostname)));
  const queue = [...new Set([a.home, a.regulations, ...(EXTRA[st] ?? []), ...prev])].map((u) => ({ u, s: 5 }));
  const seen = new Set(); let n = 0; const log = [];
  while (queue.length && n < MAX) {
    queue.sort((x, y) => y.s - x.s);
    const { u: url } = queue.shift(); if (seen.has(url)) continue; seen.add(url);
    const r = await get(url); log.push(`${r.status} ${url}${r.final && r.final !== url ? " -> " + r.final : ""} ${r.err ?? ""}`);
    if (!r.html) continue;
    const links = [];
    for (const m of r.html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
      let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), r.final); } catch { continue; }
      u.hash = "";
      const label = text(m[2]).replace(/\s+/g, " ").trim().slice(0, 100);
      if (SKIP.test(u.href)) continue;
      const sc = Math.max(score(label), score(u.pathname));
      if (sc >= 6) links.push(`${label || "(no label)"} -> ${u.href}`);
      const dom = root2(u.hostname);
      const fetchable = domains.has(dom) || u.hostname.endsWith(".gov");
      if (fetchable && sc > 0 && !seen.has(u.href) && !/\.pdf$/i.test(u.pathname)) queue.push({ u: u.href, s: sc });
    }
    n++;
    writeFileSync(`${dir}/${String(n).padStart(2, "0")}.txt`, `URL: ${r.final}\n\n${text(r.html).slice(0, 40000)}\n\nLINKS (label -> address):\n${[...new Set(links)].slice(0, 150).join("\n")}\n`);
    await new Promise((res) => setTimeout(res, 350));
  }
  writeFileSync(`${dir}/_log.txt`, log.join("\n") + "\n");
  console.log(st, n);
}
