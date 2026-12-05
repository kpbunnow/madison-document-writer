// Saved and shared report views: share, show, print, save, apply and delete.
import { authFetch } from "./helper_transport.js";
import { ReportsState } from "./state.js";
import { html, raw } from "./screen_html.js";
import { validSort } from "./report_presentation.js";
import { scopedRelativeDates } from "./reports_services_values.js";

export async function reportHelper(url, body) {
  const response = await authFetch(
      url,
      body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    ),
    data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || "Shared report preferences unavailable");
  return data;
}

export async function scopedShareReportView(services) {
  if (!services.reportById(ReportsState.S.screen)) throw new Error("Open a report before sharing a view");
  const name = prompt("Name this shared report view:");
  if (!name?.trim()) return;
  const view = {
    format: "madison-report-view",
    version: 1,
    id: String(Date.now()) + "-" + Math.random().toString(36).slice(2),
    name: name.trim().slice(0, 80),
    report: ReportsState.S.screen,
    filters: JSON.parse(JSON.stringify(ReportsState.S.F)),
    view: ReportsState.S.view,
    dateMode: ReportsState.S.dateMode,
  };
  await reportHelper("/reporting/views", view);
  services.A11Y.notify("Saved shared report view " + view.name, { severity: "success" });
}

export async function scopedShowSharedViews(services) {
  const views = (await reportHelper("/reporting/views")).views;
  services.A11Y.utility(
    "Shared report views",
    html`<p>These preferences are stored in Reporting Index/Views. Relative dates are evaluated when loaded.</p><ul>${raw(
      "".concat(
        views
          .map(
            (view) =>
              "<li>" +
              `${services.esc(view.name)}` +
              " · " +
              `${services.esc(services.reportById(view.report)?.label || view.report)}` +
              " · " +
              `${services.esc(view.dateMode)}` +
              ' <button class="btn" data-load-shared-view="' +
              `${services.esc(view.id)}` +
              '">Load view</button></li>',
          )
          .join("") || "<li>No shared views saved.</li>",
      ),
    )}</ul>`,
  );
  document.querySelectorAll("[data-load-shared-view]").forEach((button) =>
    button.addEventListener("click", () => {
      const view = views.find((x) => x.id === button.dataset.loadSharedView);
      if (!view || !services.reportById(view.report)) return;
      const previous = ReportsState.SAVED_VIEWS;
      try {
        const next = previous
          .filter((v) => v.id !== view.id)
          .concat([view])
          .slice(-40);
        localStorage.setItem(services.REPORT_VIEWS_KEY, JSON.stringify(next));
        ReportsState.SAVED_VIEWS = next;
        scopedApplyReportView(services, view.id);
        document.getElementById("utility-dialog")?.close();
      } catch {
        ReportsState.SAVED_VIEWS = previous;
        services.A11Y.notify("Could not store the shared view on this device", { severity: "error" });
      }
    }),
  );
}

export function scopedPrintReport(services) {
  if (!ReportsState.S.rep) {
    services.A11Y.notify("Open a valid report before printing", { severity: "error" });
    return;
  }
  const details = [...document.querySelectorAll(".map-table-alternative")];
  details.forEach((el) => (el.open = true));
  window.print();
}

export function scopedSaveReportView(services) {
  const name = prompt("Name this report view:");
  if (!name?.trim()) return;
  const view = {
    version: 1,
    id: String(Date.now()) + "-" + Math.random().toString(36).slice(2),
    name: name.trim().slice(0, 80),
    report: ReportsState.S.screen,
    filters: JSON.parse(JSON.stringify(ReportsState.S.F)),
    view: ReportsState.S.view,
    dateMode: ReportsState.S.dateMode,
    sort: validSort(ReportsState.S.tableSort, ReportsState.S.screen),
  };
  const next = ReportsState.SAVED_VIEWS.concat([view]).slice(-40);
  try {
    localStorage.setItem(services.REPORT_VIEWS_KEY, JSON.stringify(next));
    ReportsState.SAVED_VIEWS = next;
    ReportsState.S.savedId = view.id;
    ReportsState.S.reportNotice = "Saved view " + view.name + ".";
    services.render();
  } catch {
    ReportsState.S.reportNotice = "Could not store a saved view in this browser.";
    services.render();
  }
}

/* R61 prints a numeric subdivision without its trailing period (27.05(2)(g)2) while citation charges keep the
 canonical form (27.05(2)(g)2.). Reports filters, lists and counts use one key for both, following the
 canonical rule; stored summaries and the summarize()/case_projection mirror are unchanged. */

export function reportOrdinance(value) {
  const text = String(value ?? "").trim();
  return /\)\d+$/.test(text) ? text + "." : text;
}

export function scopedApplyReportView(services, id) {
  const x = ReportsState.SAVED_VIEWS.find((v) => v.id === id);
  if (!x) return;
  if (!services.reportById(x.report)) {
    ReportsState.S.reportNotice = "This saved report is no longer available.";
    services.render();
    return;
  }
  ReportsState.S.screen = x.report;
  ReportsState.S.F = {
    ...ReportsState.S.F,
    ...JSON.parse(JSON.stringify(x.filters)),
    areas: Array.isArray(x.filters.areas) ? x.filters.areas : [],
  };
  ReportsState.S.F.ord = reportOrdinance(ReportsState.S.F.ord);
  const dates = scopedRelativeDates(services, x.dateMode);
  if (dates) Object.assign(ReportsState.S.F, dates);
  ReportsState.S.tableSort = validSort(x.sort, x.report);
  ReportsState.S.dateMode = x.dateMode;
  ReportsState.S.view = x.view === "map" ? "map" : "table";
  ReportsState.S.savedId = x.id;
  ReportsState.S.drill = null;
  ReportsState.S.reportNotice = "Loaded " + x.name + " (" + (dates ? "relative " + x.dateMode : "fixed dates") + ").";
  services.render();
}

export function scopedDeleteReportView(services) {
  if (!ReportsState.S.savedId) return;
  const x = ReportsState.SAVED_VIEWS.find((v) => v.id === ReportsState.S.savedId);
  if (!x || !confirm("Delete saved view " + x.name + "?")) return;
  const next = ReportsState.SAVED_VIEWS.filter((v) => v.id !== x.id);
  try {
    localStorage.setItem(services.REPORT_VIEWS_KEY, JSON.stringify(next));
  } catch {
    ReportsState.S.reportNotice = "Could not remove this saved view from this browser.";
    services.render();
    return;
  }
  ReportsState.SAVED_VIEWS = next;
  ReportsState.S.savedId = "";
  ReportsState.S.reportNotice = "Saved view removed.";
  services.render();
}
