// Reports screen frame: shell, topbar, filters, freshness, actions and the report screen.
import { html, raw, html as screen } from "./screen_html.js";
import { reportNavigation, reportActions as compactActions, appliedFilters, coverage } from "./report_presentation.js";
import { ReportsState } from "./state.js";
import { LOGO, BUILD } from "./data/build_identity.js";
import { reportsScreenPropertyView, reportsScreenOwnerView, reportsScreenDataView } from "./reports_screens_views.js";
import { reportsScreenMapPanel } from "./reports_screens_map.js";
import { reportsScreenTablePanel, reportsScreenDrillPanel } from "./reports_screens_table.js";

export function reportFilterSelect(services, id, label, val, opts) {
  return html`<label class="f"><span>${raw(services.esc(label))}</span><select id="${id}">${raw(opts.map((o) => html`<option value="${raw(services.esc(o[0]))}" ${o[0] === val ? "selected" : ""}>${raw(services.esc(o[1]))}</option>`).join(""))}</select></label>`;
}

export function reportAdvancedFilters(services, F, M, sel) {
  return screen`${raw(
    F.areaType === "district"
      ? screen`<div class="f"><span>Boundaries</span><div class="seg" role="group" aria-label="District boundaries">
      <button data-boundary="current" aria-pressed="${String(F.boundary === "current")}">Current</button>
      <button data-boundary="atOpen" aria-pressed="${String(F.boundary === "atOpen")}" title="Only available if a parcel lookup was saved on or before the inspection date">When opened</button></div></div>`
      : "",
  )}
    ${raw(sel("f-vtype", "Violation type", F.vtype, [["", "All types"]].concat(M.types.map((t) => [t.key, t.label]))))}
    ${raw(sel("f-ord", "Ordinance", F.ord, [["", "All ordinances"]].concat(M.ords.map((o) => [o, o]))))}
    ${raw(
      sel(
        "f-status",
        "Status",
        F.status,
        [
          ["", "Any status"],
          ["open", "Open (not closed)"],
        ].concat(services.STATUSES.map((s) => [s, s])),
      ),
    )}`;
}

/* reports functions; direct dependencies use explicit shared state. */

export function reportsScreenShell(services) {
  const nav = reportNavigation(services.reports_reportpresentationContext());
  const more = [
    ["property", "Property"],
    ["owner", "Owner"],
    ["data", "Data and definitions"],
    ["deposit", "Deposit schedule"],
  ]
    .map(
      ([k, l]) =>
        screen`<button class="rail-item" data-screen="${String(k)}" ${raw(ReportsState.S.screen === k ? 'aria-current="page"' : "")}><span>${raw(services.esc(l))}</span></button>`,
    )
    .join("");
  return screen`<div class="app">
    <aside class="rail">
      <div class="rail-brand"><img class="rail-logo" src="${String(LOGO)}" alt="City of Madison Building Inspection"><div class="rail-sub">Reports</div></div>
      <nav><a class="rail-item" href="madison-document-writer.html">← Document Writer</a>${raw(nav)}<div class="rail-group">Look up</div>${raw(more)}</nav>
      <div class="rail-foot">Read-only. Nothing here changes a case.<span class="build">Build ${raw(services.esc(BUILD))}</span></div>
    </aside>
    <div class="main">${raw(
      ReportsState.S.phase === "loading"
        ? screen`<div class="loading">${raw(services.esc(ReportsState.S.msg))}</div>`
        : ReportsState.S.phase === "error"
          ? screen`<div class="content"><div class="banner alert">${raw(services.esc(ReportsState.S.error))}</div><div><button class="btn btn-primary" data-act="reload">Try again</button></div></div>`
          : reportsScreenScreenFrame(services),
    )}</div></div>`;
}

export function reportsScreenScreenFrame(services) {
  if (ReportsState.S.screen === "deposit")
    return screen`${raw(reportsScreenTopbar(services, "Deposit schedule", "Read the reviewed law in force on a selected date."))}<div class="content">${raw(services.depositSchedule.html())}</div>`;
  const r = services.reportById(ReportsState.S.screen);
  if (r) return reportsScreenReportScreen(services, r);
  if (ReportsState.S.screen === "property")
    return screen`${raw(
      reportsScreenTopbar(
        services,
        "Property",
        "Every case at a parcel or address, with its documents, visits and items.",
        '<button class="btn" data-act="reload">Refresh data</button>',
      ),
    )}<div class="content">${raw(reportsScreenFreshness(services))}${raw(reportsScreenPropertyView(services))}</div>`;
  if (ReportsState.S.screen === "owner")
    return screen`${raw(
      reportsScreenTopbar(
        services,
        "Owner",
        "Every case under one mailing address, and every owner name seen there.",
        '<button class="btn" data-act="reload">Refresh data</button>',
      ),
    )}<div class="content">${raw(reportsScreenFreshness(services))}${raw(reportsScreenOwnerView(services))}</div>`;
  return screen`${raw(
    reportsScreenTopbar(
      services,
      "Data and definitions",
      "What the reports are built from, and how each term is counted.",
      screen`<button class="btn" data-act="reload">Refresh data</button><button class="btn" data-act="refreshParcels">Check parcels again</button>`,
    ),
  )}<div class="content">${raw(reportsScreenDataView(services))}</div>`;
}

export function reportsScreenReportActions(services) {
  return compactActions(services.reports_reportpresentationContext());
}

export function reportsScreenTopbar(services, title, lede, acts) {
  return screen`<header class="topbar"><div><h1>${raw(services.esc(title))}</h1><div class="lede">${raw(services.esc(lede))}</div></div><div class="topbar-actions">${raw(acts || "")}</div></header>`;
}

export function reportsScreenFiltersBar(services, dateMode) {
  const F = ReportsState.S.F,
    M = ReportsState.S.M;
  const allAreas = services.facts.uniq(M.counted.map((c) => services.facts.areaKey(c, F))).sort(services.facts.areaSort);
  const dates =
    dateMode === "asOf"
      ? screen`<label class="f"><span>As of</span><input type="date" id="f-asOf" value="${raw(services.esc(F.asOf))}"></label>`
      : screen`<label class="f"><span>From</span><input type="date" id="f-from" value="${raw(services.esc(F.from))}"></label>
      <label class="f"><span>To</span><input type="date" id="f-to" value="${raw(services.esc(F.to))}"></label>`;
  const sel = (id, label, val, opts) => reportFilterSelect(services, id, label, val, opts);
  return screen`<div class="filters">
    <div class="report-primary-controls"><details id="report-selector" class="report-selector"><summary>Report: ${services.reportById(ReportsState.S.screen)?.label || "Choose report"}</summary><div role="group" aria-label="Choose report">${raw(services.REPORTS.map((r) => screen`<button type="button" data-screen="${r.id}" ${raw(r.id === ReportsState.S.screen ? 'aria-current="page"' : "")}>${r.label}</button>`).join(""))}</div></details>${raw(dates)}<button class="btn" data-act="reload">Refresh data</button></div><div class="quickdates"><span>Quick range</span><button data-period="month">This month</button><button data-period="year">This year</button><button data-period="all">All dates</button></div>
    ${raw(sel("f-inspector", "Inspector", F.inspector, [["", "All inspectors"]].concat(M.inspectors.map((n) => [n, n]))))}
    <details id="report-more-filters" class="more-filters"><summary>More filters</summary><div class="advanced-filters">
    <div class="f"><span>Area</span><div class="seg" role="group" aria-label="Area type">
      <button data-areatype="district" aria-pressed="${String(F.areaType === "district")}">Alder district</button>
      <button data-areatype="zip" aria-pressed="${String(F.areaType === "zip")}">ZIP code</button></div></div>
    <div class="f"><span>Areas</span><details class="areas" ${raw(ReportsState.S.areasOpen ? "open" : "")} id="f-areas"><summary>${raw(F.areas.length ? services.esc(F.areas.map((a) => services.facts.areaLabel(a)).join(", ")) : "All areas")}</summary>
      <div class="pop">${raw(
        allAreas
          .map(
            (a) =>
              screen`<label><input type="checkbox" data-area="${raw(services.esc(a))}" ${raw(F.areas.indexOf(a) >= 0 ? "checked" : "")}>${raw(services.esc(services.facts.areaLabel(a)))}</label>`,
          )
          .join("") || '<div class="small">No areas yet</div>',
      )}</div></details></div>
    ${raw(reportAdvancedFilters(services, F, M, sel))}
    </div></details>
    ${raw(appliedFilters(services.reports_reportpresentationContext(), dateMode))}
  </div>`;
}

export function reportsScreenFreshness(services) {
  return coverage(services.reports_reportpresentationContext());
}

export function reportsScreenReportScreen(services, r) {
  if (r.date === "period" && ReportsState.S.F.from > ReportsState.S.F.to) {
    ReportsState.S.rep = null;
    return screen`${raw(
      reportsScreenTopbar(services, r.label, r.lede, services.actions()) + reportsScreenFiltersBar(services, r.date),
    )}<div class="content"><div class="banner alert">The start date must be on or before the end date.</div></div>`;
  }

  const res = r.run(ReportsState.S.M, ReportsState.S.F);
  ReportsState.S.rep = { r: r, res: res };
  const dateTxt =
    r.date === "asOf"
      ? "As of " + services.fmtDate(ReportsState.S.F.asOf)
      : services.fmtDate(ReportsState.S.F.from) + " to " + services.fmtDate(ReportsState.S.F.to);
  const body = ReportsState.S.view === "map" ? reportsScreenMapPanel(services, r, res) : reportsScreenTablePanel(services, res, dateTxt);
  const primary = res.total && res.total.find((x) => x && typeof x === "object" && x.fmt === "int");
  return screen`${raw(
    reportsScreenTopbar(services, r.n + ". " + r.label, r.lede, services.actions()) + reportsScreenFiltersBar(services, r.date),
  )}<div class="content">${raw(ReportsState.S.reportNotice ? screen`<div class="banner info" role="status">${raw(services.esc(ReportsState.S.reportNotice))}</div>` : "")}${raw(reportsScreenFreshness(services))}${raw(
    primary
      ? screen`<div class="report-kpi"><strong>${String(services.fmtNum(primary.n))}</strong><span>${raw(services.esc(res.cols[1] || "matching records"))} · ${raw(services.esc(dateTxt))}</span></div>`
      : "",
  )}
      <div class="panel"><div class="panel-h"><div><h2>${raw(services.esc(r.label))}</h2><div class="sub">${raw(services.esc(dateTxt))}${raw(services.esc(reportsScreenFilterSummary(services)))}</div></div>
        <div class="seg" role="group" aria-label="View"><button data-view="table" aria-pressed="${String(ReportsState.S.view === "table")}">Table</button><button data-view="map" aria-pressed="${String(ReportsState.S.view === "map")}">Map</button></div></div>
        ${raw(body)}</div>
      ${raw(ReportsState.S.drill ? reportsScreenDrillPanel(services) : "")}</div>`;
}

export function reportsScreenFilterSummary(services) {
  const F = ReportsState.S.F,
    p = [];
  if (F.areas.length) p.push(F.areas.map((a) => services.facts.areaLabel(a)).join(", "));
  if (F.inspector) p.push(F.inspector);
  if (F.vtype) p.push(reportTypeLabel(F.vtype));
  if (F.ord) p.push(F.ord);
  reportStatusFilters(services, F, p);
  return p.length ? ". Filtered to " + p.join("; ") : "";
}

export const reportTypeLabel = (vtype) => (ReportsState.S.M.types.find((t) => t.key === vtype) || {}).label || vtype;

export function reportStatusFilters(services, F, p) {
  if (F.status) p.push(F.status === "open" ? "open cases" : F.status);
  if (F.owner) p.push(services.facts.ownerKeyLabel(F.owner));
  if (F.areaType === "district" && F.boundary === "atOpen") p.push("districts as they were when each case opened");
}
