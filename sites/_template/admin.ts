// Static data-review page. Built into every site at /admin.html (not linked from the map, not
// indexed). For each layer it reads data/review/<id>.json, written by
// `node pipeline/run.mjs <ids> --review` in the refresh workflow, so the Cloudflare preview of a
// refresh pull request shows exactly what that pull request changes (newest first).
// No server, no login: approving = merging the pull request.
import "./admin.css";

interface Row { fips: string; county: string; st: string; from?: string; to?: string }
interface LayerReview {
  generated: string;
  id: string; title: string; file: string; flagged: boolean; fraction: number;
  asOf: { from: string | null; to: string };
  totals: { counties: number; added: number; removed: number; changed: number };
  added: Row[]; removed: Row[]; changed: Row[];
}
interface Manifest { layers: Record<string, { title: string; asOf: string; refresh: string; counties: number; file: string }> }

const STALE: Record<string, number> = { daily: 2, weekly: 10, monthly: 40, quarterly: 100, annual: 400 };
const root = document.getElementById("admin")!;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const days = (iso: string) => Math.floor((Date.now() - Date.parse(iso + "T00:00:00Z")) / 86_400_000);

async function json<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(path, { cache: "no-store" });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

function table(rows: Row[], kind: "changed" | "added" | "removed") {
  if (!rows.length) return "";
  const head = kind === "changed" ? "<th>Before</th><th>After</th>" : kind === "added" ? "<th>New status</th>" : "<th>Old status</th>";
  const body = rows
    .map((r) => {
      const cells = kind === "changed" ? `<td>${esc(r.from)}</td><td>${esc(r.to)}</td>` : `<td>${esc(kind === "added" ? r.to : r.from)}</td>`;
      return `<tr data-q="${esc(`${r.county} ${r.st} ${r.fips}`.toLowerCase())}"><td>${esc(r.county)}, ${esc(r.st)}</td><td><code>${esc(r.fips)}</code></td>${cells}</tr>`;
    })
    .join("");
  const title = { changed: "Changed", added: "Added (was No data)", removed: "Removed (now No data)" }[kind];
  return `<h3>${title} <span class="adm-count">${rows.length}</span></h3>
    <div class="adm-scroll"><table><thead><tr><th>County</th><th>FIPS</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

async function main() {
  const manifest = await json<Manifest>("data/manifest.json");
  const ids = Object.keys(manifest?.layers ?? {});
  const reviews = (await Promise.all(ids.map((id) => json<LayerReview>(`data/review/${id}.json`))))
    .filter((r): r is LayerReview => !!r)
    .sort((a, b) => b.generated.localeCompare(a.generated));
  document.title = "Data review";
  let html = `<h1>Data review</h1>
    <p class="adm-muted">Approve a data refresh by merging its pull request on GitHub. This page only shows what changed.</p>`;

  if (reviews.length) {
    html += `<p class="adm-muted">Latest refresh of each automated layer, newest first. On a refresh pull request's preview, the top one is that pull request.</p>
      <label class="adm-filter">Filter counties <input id="q" type="search" placeholder="County, state or FIPS"></label>`;
    for (const l of reviews) {
      html += `<section class="adm-card${l.flagged ? " adm-flag" : ""}">
        <h2>${esc(l.title)} <code>${esc(l.id)}</code></h2>
        <p class="adm-muted">Refresh generated ${esc(new Date(l.generated).toLocaleString())}</p>
        ${l.flagged ? `<p class="adm-warn">Large change: ${(l.fraction * 100).toFixed(0)}% of counties changed. Check the source before merging.</p>` : ""}
        <p>As of <strong>${esc(l.asOf.to)}</strong> (was ${esc(l.asOf.from ?? "not published")}) · ${l.totals.counties} counties ·
          +${l.totals.added} added · −${l.totals.removed} removed · ${l.totals.changed} changed</p>
        ${table(l.changed, "changed")}${table(l.added, "added")}${table(l.removed, "removed")}
        ${!l.totals.added && !l.totals.removed && !l.totals.changed ? "<p>No county changes (dates or notes only).</p>" : ""}
      </section>`;
    }
  } else {
    html += `<p class="adm-card">No automated refresh has run yet.</p>`;
  }

  if (manifest) {
    const rows = Object.entries(manifest.layers)
      .map(([id, m]) => {
        const age = days(m.asOf);
        const stale = age > (STALE[m.refresh] ?? 400);
        return `<tr><td>${esc(m.title)} <code>${esc(id)}</code></td><td>${esc(m.asOf)}</td><td>${esc(m.refresh)}</td><td>${m.counties}</td><td class="${stale ? "adm-stale" : ""}">${stale ? `Overdue (${age} days)` : "OK"}</td></tr>`;
      })
      .join("");
    html += `<section class="adm-card"><h2>All published layers</h2><div class="adm-scroll"><table>
      <thead><tr><th>Layer</th><th>As of</th><th>Refresh</th><th>Counties</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }
  root.innerHTML = html;

  document.getElementById("q")?.addEventListener("input", (e) => {
    const q = (e.target as HTMLInputElement).value.trim().toLowerCase();
    root.querySelectorAll<HTMLTableRowElement>("tr[data-q]").forEach((tr) => (tr.hidden = !!q && !tr.dataset.q!.includes(q)));
  });
}

main();
