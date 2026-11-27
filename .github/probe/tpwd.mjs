// Temporary: save the text of TPWD Outdoor Annual county hunting-season pages (all 254 counties).
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
const ref = JSON.parse(readFileSync("pipeline/reference/counties.json", "utf8")).counties.filter((c) => c[3] === "TX");
const UA = "wildlife-map-research (open data project; github.com/minyart-dot/wildlife-map-nationwide)";
const slug = (name) => name.toLowerCase().replace(/[.']/g, "").replace(/\s+/g, "-");
const text = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, " ")
  .replace(/<(br|p|div|li|h[1-6]|tr|dt|dd|section)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&ndash;|&#8211;/g, "–").replace(/&mdash;/g, "—")
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
mkdirSync("research/tpwd/counties", { recursive: true });
const log = [];
let saved = 0;
for (const [fips, name] of ref) {
  const url = `https://tpwd.texas.gov/regulations/outdoor-annual/regs/counties/${slug(name)}`;
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(25000) });
    log.push(`${r.status} ${fips} ${url}${r.url !== url ? " -> " + r.url : ""}`);
    if (r.ok) {
      const html = await r.text();
      if (saved < 3) writeFileSync(`research/tpwd/counties/${fips}.html`, html); // a few raw pages for structure
      writeFileSync(`research/tpwd/counties/${fips}.txt`, `URL: ${r.url}\n\n${text(html)}\n`);
      saved++;
    }
  } catch (e) { log.push(`ERR ${fips} ${url} ${e}`); }
  await new Promise((res) => setTimeout(res, 500));
}
writeFileSync("research/tpwd/_log.txt", log.join("\n") + "\n");
console.log("saved", saved, "of", ref.length);
