// Report property, case, owner and data views.
import { normParcel } from "../assets/shared.js";
import { ReportsState } from "./state.js";
import { html as screen, raw } from "./screen_html.js";
import {
  reportCaseTimeline,
  reportCaseMetadataHTML,
  reportCaseViolationRowsHTML,
  reportCoverageListHTML,
  unlocatedReportCaseReason,
  reportCoverageRowsHTML,
  reportOutlineCoverageHTML,
} from "./reports_screens_case.js";
import { reportsScreenCaseTable } from "./reports_screens_table.js";

export function reportsScreenPropertyHits(services, q) {
  const t = String(q || "")
    .trim()
    .toUpperCase();
  if (!t) return [];
  const pk = normParcel(t);
  return ReportsState.S.M.cases.filter(
    (c) => (pk && c.parcelKey === pk) || c.number.toUpperCase() === t || (t.length >= 3 && c.address.toUpperCase().indexOf(t) >= 0),
  );
}

export function reportsScreenOpenCase(services, no) {
  const c = ReportsState.S.M.byNo[no];
  if (!c) return;
  const q = c.parcelKey ? c.parcel : c.address;
  ReportsState.S.screen = "property";
  ReportsState.S.prop = { q: q, hits: reportsScreenPropertyHits(services, q) };
  ReportsState.S.drill = null;
  services.render();
  window.scrollTo(0, 0);
}

export function reportsScreenPropertyView(services) {
  const p = ReportsState.S.prop;
  // Search results belong to the current verified model; a refresh can change facts, add matches or exclude records.
  if (p.hits != null) p.hits = reportsScreenPropertyHits(services, p.q);
  const hits = p.hits;
  return screen`<div class="panel"><div class="panel-b"><div class="search">
      <input id="pv-q" type="search" value="${raw(services.esc(p.q))}" placeholder="Parcel number, address or case number" aria-label="Parcel number, address or case number">
      <button class="btn btn-primary" data-act="propGo">Find</button></div></div></div>
    ${raw(
      hits == null
        ? ""
        : !hits.length
          ? screen`<div class="empty">No case matches &ldquo;${raw(services.esc(p.q))}&rdquo;.</div>`
          : hits.map((...args) => reportsScreenCaseCard(services, ...args)).join(""),
    )}`;
}

export function reportsScreenCaseCard(services, c) {
  const outc = { corrected: "Corrected", progress: "Progress made", none: "No change", noaccess: "No access" };
  const ev = reportCaseTimeline(services, c);
  return screen`<div class="card-case"><div class="cc-h"><div><h3>${raw(services.esc(c.address))}</h3><div class="small">Case ${raw(services.esc(c.number))} <button class="linkish" data-writer="${raw(services.esc(c.number))}">Open case in Writer</button>${raw(c.description ? ", " + services.esc(c.description) : "")}</div></div>
      <div><span class="st st-${raw(services.esc(c.status))}">${raw(services.esc(c.status))}</span></div></div>
    ${raw(reportCaseMetadataHTML(services, c))}<ul class="timeline">${raw(
      ev.map((e) => screen`<li><span class="d">${raw(services.esc(services.fmtDate(e.d)))}</span><span>${raw(e.t)}</span></li>`).join("") ||
        '<li><span class="d"></span><span class="small">No documents issued</span></li>',
    )}</ul>
    <div class="tw"><table class="rep"><thead><tr><th class="n">Item</th><th>Violation</th><th>Type</th><th>Status</th><th class="n">Visits</th><th>Citations</th></tr></thead><tbody>
      ${raw(reportCaseViolationRowsHTML(services, c, outc) || '<tr><td colspan="6" class="small">No violation items on an issued notice</td></tr>')}
    </tbody></table></div></div>`;
}

export function reportsScreenOwnerView(services) {
  const o = ReportsState.S.own,
    g = services.facts.groupBy(
      ReportsState.S.M.cases.filter((c) => c.ownerKey),
      (c) => c.ownerKey,
    );
  const q = String(o.q || "")
    .trim()
    .toUpperCase();
  const matches = q
    ? Array.from(g.keys()).filter((k) => k.indexOf(services.facts.normStreet(q)) >= 0 || g.get(k).some((c) => c.owner.toUpperCase().indexOf(q) >= 0))
    : [];
  const sel = o.key && g.get(o.key);
  return screen`<div class="panel"><div class="panel-b"><div class="search">
      <input id="ow-q" type="search" value="${raw(services.esc(o.q))}" placeholder="Owner name or mailing address" aria-label="Owner name or mailing address">
      <button class="btn btn-primary" data-act="ownGo">Find</button></div>
    ${raw(
      q && !sel
        ? matches.length
          ? screen`<div class="tw" style="margin-top:12px"><table class="rep"><thead><tr><th>Mailing address</th><th>Owner names seen</th><th class="n">Cases</th></tr></thead><tbody>
      ${raw(
        matches
          .map(
            (k) =>
              screen`<tr><td><button class="linkish" data-owner="${raw(services.esc(k))}">${raw(services.esc(services.facts.ownerKeyLabel(k)))}</button></td><td>${raw(services.esc(services.facts.uniq(g.get(k).map((c) => c.owner)).join("; ")))}</td><td class="n">${String(services.fmtNum(g.get(k).length))}</td></tr>`,
          )
          .join(""),
      )}
      </tbody></table></div>`
          : screen`<div class="empty">No owner matches &ldquo;${raw(services.esc(o.q))}&rdquo;.</div>`
        : "",
    )}
    </div></div>
    ${raw(
      sel
        ? screen`<div class="panel"><div class="panel-h"><div><h2>${raw(services.esc(services.facts.ownerKeyLabel(o.key)))}</h2>
        <div class="sub">${String(services.plural(sel.length, "case"))} at ${String(services.plural(services.facts.uniq(sel.map((c) => c.parcelKey || c.address)).length, "property", "properties"))}. Owner names seen: ${raw(services.esc(services.facts.uniq(sel.map((c) => c.owner)).join("; ")))}</div></div>
        <button class="btn" data-act="useOwner">Filter the reports to this owner</button></div>
      ${raw(reportsScreenCaseTable(services, sel))}</div>`
        : "",
    )}`;
}

export function reportsScreenDataView(services) {
  const x = ReportsState.S.raw,
    M = ReportsState.S.M,
    a = ReportsState.S.areas || {};
  const unlocated = M.counted.filter((c) => !c.located);
  const li = (l) => reportCoverageListHTML(services, l);
  const why = unlocatedReportCaseReason;
  return screen`<div class="panel"><div class="panel-h"><h2>Coverage and next actions</h2></div><div class="panel-b"><p>For missing, stale or excluded summaries: open Document Writer → Tools &amp; settings → Saved work and connection → Connection checks and technical details → Storage diagnostics → Rebuild reporting index. Resolve unreadable or integrity errors in the affected case before rebuilding; rebuilding does not repair history. Refresh Reports afterward.</p><details id="report-proof"><summary>Record proof and excluded files</summary>
    <ul class="defs">
      ${raw(reportCoverageRowsHTML(services, x, M, unlocated, li, why))}${raw(reportOutlineCoverageHTML(services, a, M))}
    </ul></details></div></div>
  <div class="panel"><div class="panel-b"><details id="report-definitions"><summary>Data definitions</summary><ul class="defs">
    ${raw(services.DEFINITIONS.map((d) => screen`<li><b>${raw(services.esc(d[0]))}.</b> ${raw(services.esc(d[1]))}</li>`).join(""))}
  </ul></details></div></div>`;
}
