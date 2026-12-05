import { helperStop } from "./helper_stopped.js";
import { ReportsState } from "./state.js";
import { authFetch } from "./helper_transport.js";
import { rememberUI, restoreUI } from "./report_presentation.js";
import {
  scopedDaysBetween,
  median,
  scopedNormStreet,
  addressOwnerKey,
  ringHas,
  polyHas,
  detectField,
  scopedRelativeDates,
} from "./reports_services_values.js";
import {
  reportHelper,
  scopedShareReportView,
  scopedShowSharedViews,
  scopedPrintReport,
  scopedSaveReportView,
  reportOrdinance,
  scopedApplyReportView,
  scopedDeleteReportView,
} from "./reports_services_views.js";
import { scopedReportsChannel, scopedOpenInWriter } from "./reports_services_writer.js";
import { ordSort, areaKey, areaSort, versionAt, noticeAt, statusAt, violationAt, scopedViolOpenAt, groupBy } from "./reports_services_status.js";
import { mergeParcelLookup, appendReportSummary } from "./reports_services_rows.js";
import {
  reportCounted,
  reportNoticeIncluded,
  reportStatusIncluded,
  reportIdentityIncluded,
  reportViolationIncluded,
  prepareReportParcelCache,
  reportCellValue,
  scopedCurrentReportRows,
  scopedExportReportCSV,
  humanCorrectionValue,
} from "./reports_services_filters.js";

async function getJSON(url, opts) {
  const r = await authFetch(url, opts);
  let j = null;
  try {
    j = await r.json();
  } catch {
    throw new Error("The helper answered " + r.status + " without readable report data. Refresh or contact IT.");
  }
  if (!j || !r.ok) throw new Error((j && j.error) || url + " answered " + r.status + " with nothing readable");
  return j;
}

// Not named render: the bundle's top-level names are page globals, and the Reports page's render belongs to reports_core.
function renderReports(services) {
  const app = document.getElementById("app");
  if (!app || helperStop.stopped) return;
  const ui = rememberUI();
  ReportsState.S.rep = null;
  app.innerHTML = services.shell();
  services.A11Y.enhance();
  restoreUI(ReportsState.S, ui);
  if (ReportsState.S.phase === "ready" && ReportsState.S.view === "map" && services.reportById(ReportsState.S.screen)) services.drawMap();
}

// A batch that found nothing because the city parcel layer could not be reached (no parcels, none confirmed missing).
const unreachableBatch = (lk, ids) => !lk.ok && !lk.partial && !(lk.missing || []).length && !ids.some((k) => (lk.parcels || {})[k]);

// Batches of 500 parcels; a failed lookup leaves the rest unlocated. False when this load was superseded.
// After two unreachable batches in a row the rest are not attempted for this load: during a City GIS outage every
// batch otherwise waits on the layer in turn, which took minutes at 20,000 cases.
async function lookUpReportParcels(services, get, need, refreshParcels, superseded) {
  ReportsState.S.msg = "Looking up " + services.plural(need.length, "parcel") + " on the city parcel layer…";
  services.render();
  let unreachable = 0;
  try {
    for (let offset = 0; offset < need.length; offset += 500) {
      ReportsState.S.msg = "Looking up parcels " + (offset + 1) + "–" + Math.min(offset + 500, need.length) + " of " + need.length + "…";
      services.render();
      const lk = await get("/reporting/parcels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: need.slice(offset, offset + 500), refresh: !!refreshParcels }),
      });
      if (superseded()) return false;
      mergeParcelLookup(services, lk);
      unreachable = unreachableBatch(lk, need.slice(offset, offset + 500)) ? unreachable + 1 : 0;
      const remaining = need.length - offset - 500;
      if (unreachable >= 2 && remaining > 0) {
        ReportsState.S.parcelNote =
          (lk.error || "The city parcel layer could not be reached") +
          ". The remaining " +
          services.plural(remaining, "parcel") +
          (refreshParcels
            ? " were not refreshed; cached locations are retained where available, and other cases are shown as unlocated. Refresh to try again."
            : " were not looked up and are shown as unlocated; refresh to try again.");
        break;
      }
    }
  } catch (e) {
    if (superseded()) return false;
    ReportsState.S.parcelNote =
      "The parcel lookup failed (" + (e.message || e) + "). Cached locations are retained where available; other cases are shown as unlocated.";
  }
  return true;
}

// Area outlines are optional: without them areas are not shaded. False when this load was superseded.
async function loadReportAreas(services, get, superseded) {
  ReportsState.S.msg = "Loading area outlines…";
  services.render();
  try {
    const areas = await get("/reporting/areas");
    if (superseded()) return false;
    ReportsState.S.areas = areas;
  } catch (e) {
    if (superseded()) return false;
    ReportsState.S.areas = { ok: false, notes: ["Area outlines could not be loaded (" + (e.message || e) + ")."] };
  }
  return true;
}

function reportLoadError(e) {
  return location.protocol === "file:"
    ? "This page was opened as a file. Open it from the Document Writer (Reports, in the left rail) so it can read the case folder."
    : "The reporting data could not be read: " +
        (e.message || e) +
        ". Check that the Document Writer window is open and the share is reachable, then try again.";
}

function reportCaseOk(services, c, F, opt) {
  if (!reportNoticeIncluded(c, opt, versionAt, noticeAt)) return false;
  if (!reportIdentityIncluded(c, F, opt, areaKey)) return false;
  const status = opt && opt.asOf ? statusAt(c, opt.asOf) : c.status;
  if (!reportStatusIncluded(services, c, F, opt, status)) return false;
  if (!reportViolationIncluded(services, c, F, opt, violationAt)) return false;
  return true;
}

// The Reports model from its sorted cases: lookup by number, counted cases and the filter choices they offer.
function reportModel(services, cases, versionStale, distField, zipField) {
  const byNo = {};
  cases.forEach((c) => {
    byNo[c.number] = c;
  });
  const counted = cases.filter(reportCounted);
  const types = {};
  counted.forEach((c) =>
    c.violations.forEach((v) => {
      types[v.type] = v.typeLabel;
    }),
  );
  const ords = services
    .uniq(counted.flatMap((c) => c.violations.flatMap((v) => v.sections).concat(c.citations.map((x) => x.ordinance))).filter(Boolean))
    .sort(ordSort);
  return {
    cases: cases,
    byNo: byNo,
    counted: counted,
    versionStale: versionStale,
    inspectors: services
      .uniq(
        counted
          .flatMap((c) =>
            [c.inspector].concat(
              c.citations.map((x) => x.by),
              c.referrals.map((x) => x.by),
            ),
          )
          .filter(Boolean),
      )
      .sort(),
    types: Object.keys(types)
      .map((k) => ({ key: k, label: types[k] }))
      .sort((a, b) => (a.label < b.label ? -1 : 1)),
    ords: ords,
    distField: distField,
    zipField: zipField,
  };
}

// The Reports owner's methods, in their original order; load, model, filter and render stay in the factory, where
// their retained references are spliced.
function reportsOwnerAPI(services, { loadAll, buildModel, caseOk, render }) {
  return {
    reportCellValue,
    currentReportRows: (...args) => scopedCurrentReportRows(services, ...args),
    exportReportCSV: (...args) => scopedExportReportCSV(services, ...args),
    humanCorrectionValue,
    reportHelper,
    shareReportView: (...args) => scopedShareReportView(services, ...args),
    showSharedViews: (...args) => scopedShowSharedViews(services, ...args),
    printReport: (...args) => scopedPrintReport(services, ...args),
    daysBetween: (...args) => scopedDaysBetween(services, ...args),
    median,
    normStreet: (...args) => scopedNormStreet(services, ...args),
    ownerKey: (...args) => addressOwnerKey(services, ...args),
    ringHas,
    polyHas,
    detectField,
    relativeDates: (...args) => scopedRelativeDates(services, ...args),
    saveReportView: (...args) => scopedSaveReportView(services, ...args),
    reportOrdinance,
    applyReportView: (...args) => scopedApplyReportView(services, ...args),
    deleteReportView: (...args) => scopedDeleteReportView(services, ...args),
    reportsChannel: (...args) => scopedReportsChannel(services, ...args),
    openInWriter: (...args) => scopedOpenInWriter(services, ...args),
    getJSON,
    loadAll,
    buildModel,
    ordSort,
    areaKey,
    areaSort,
    caseOk,
    versionAt,
    noticeAt,
    statusAt,
    violationAt,
    violOpenAt: (...args) => scopedViolOpenAt(services, ...args),
    groupBy,
    render,
  };
}

export function createReportsServices(services) {
  /* Reports owner: load/model/filter stay here (their retained references are spliced into this factory);
     the other operations are module functions that receive this owner's scoped services. */
  function ownerKey(addr) {
    return addressOwnerKey(services, addr);
  }
  function render() {
    return renderReports(services);
  }

  let loadSequence = 0,
    loadController = null;
  async function loadAll(refreshParcels) {
    const sequence = ++loadSequence;
    loadController?.abort();
    const controller = new AbortController();
    loadController = controller;
    const get = async (url, opts = {}) => {
      const result = await getJSON(url, { ...opts, signal: controller.signal });
      if (sequence !== loadSequence) throw new Error("Superseded report read");
      return result;
    };
    ReportsState.S.phase = "loading";
    ReportsState.S.error = "";
    ReportsState.S.msg = "Reading the reporting index…";
    services.render();
    try {
      const idx = await get("/reporting/index");
      if (sequence !== loadSequence) return;
      if (!idx.ok) throw new Error(idx.error || "the index could not be read");
      ReportsState.S.raw = idx;
      ReportsState.S.msg = "Reading the parcel cache…";
      services.render();
      const pc = await get("/reporting/parcels");
      if (sequence !== loadSequence) return;
      const need = prepareReportParcelCache(services, idx, pc, refreshParcels);
      const superseded = () => sequence !== loadSequence;
      if (need.length && !(await lookUpReportParcels(services, get, need, refreshParcels, superseded))) return;
      if (superseded()) return;
      if (!(await loadReportAreas(services, get, superseded))) return;
      if (superseded()) return;
      ReportsState.S.M = buildModel(idx.summaries, ReportsState.S.parcels, ReportsState.S.areas);
      ReportsState.S.phase = "ready";
    } catch (e) {
      if (sequence !== loadSequence) return;
      ReportsState.S.phase = "error";
      ReportsState.S.error = reportLoadError(e);
    }
    services.render();
  }

  function buildModel(summaries, parcels, areas) {
    const zipFC = areas && areas.zips,
      zipField = zipFC ? detectField(zipFC, "zip") : "";
    const distFC = areas && areas.districts,
      distField = distFC ? detectField(distFC, "district") : "";
    const cases = [],
      versionStale = [];
    summaries.forEach((s) => appendReportSummary({ s, services, parcels, zipFC, zipField, cases, versionStale, ownerKey, polyHas, reportOrdinance }));
    cases.sort((a, b) => (a.opened === b.opened ? (a.number < b.number ? -1 : 1) : a.opened < b.opened ? 1 : -1));
    return reportModel(services, cases, versionStale, distField, zipField);
  }

  function caseOk(c, F, opt) {
    return reportCaseOk(services, c, F, opt);
  }

  return reportsOwnerAPI(services, { loadAll, buildModel, caseOk, render });
}
