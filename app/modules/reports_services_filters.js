// Report inclusion filters, cell values, current rows and CSV export.
import { ReportsState } from "./state.js";
import { normParcel, downloadText, csvText } from "../assets/shared.js";
import { orderedRows, validSort } from "./report_presentation.js";

/* Reports count a case with an issued notice, or a snow case that has or ever had an issued citation. */
export function reportCounted(c) {
  return c.noticeIssued || (c.caseType === "snow-10.28" && (c.citations.length > 0 || c.documents.some((d) => d.type === "citation")));
}

/* A snow case counts while it has a current citation; as of an earlier day it counts if a citation was effective that
   day, even if it was withdrawn later (a later withdrawal must not rewrite an earlier count). */
export function reportSnowNoticeIncluded(c, opt, versionAt) {
  if (opt && opt.asOf) return c.documents.some((d) => d.type === "citation" && versionAt(d, opt.asOf));
  return c.citations.length > 0;
}

export function reportStandardNoticeIncluded(c, opt, noticeAt) {
  if (!c.noticeIssued) return false;
  if (opt && opt.asOf) {
    if (!noticeAt(c, opt.asOf)) return false;
  } else if (c.noticeActive === false) return false;
  return true;
}

export function reportNoticeIncluded(c, opt, versionAt, noticeAt) {
  if (opt && opt.noNotice) return true;
  return c.caseType === "snow-10.28" ? reportSnowNoticeIncluded(c, opt, versionAt) : reportStandardNoticeIncluded(c, opt, noticeAt);
}

export function reportStatusIncluded(services, c, F, opt, status) {
  if (
    F.status &&
    (F.status === "open"
      ? ["Closed", "Withdrawn"].includes(status) || (c.caseType === "snow-10.28" && c.closedOn && c.closedOn <= (opt?.asOf || services.currentDay()))
      : status !== F.status)
  )
    return false;
  return true;
}

export function reportIdentityIncluded(c, F, opt, areaKey) {
  if (F.areas.length && F.areas.indexOf(areaKey(c, F)) < 0) return false;
  if (F.inspector && !(opt && opt.noInspector) && c.inspector !== F.inspector) return false;
  if (F.owner && c.ownerKey !== F.owner) return false;
  return true;
}

export function reportViolationIncluded(services, c, F, opt, violationAt) {
  if (
    (F.vtype || F.ord) &&
    !(opt && opt.noViol) &&
    !c.violations.some((v) => {
      const at = opt && opt.asOf ? violationAt(v, opt.asOf) : v;
      return at && !at.withdrawn && services.violOk(at, F);
    })
  )
    return false;
  return true;
}

export function prepareReportParcelCache(services, idx, pc, refreshParcels) {
  ReportsState.S.parcels = (pc && pc.parcels) || {};
  ReportsState.S.parcelMissing = (pc && pc.missing) || [];
  ReportsState.S.parcelNote = "";
  const keys = services.uniq(idx.summaries.map((s) => normParcel((s["case"] || {}).parcel)).filter(Boolean));
  return refreshParcels ? keys : keys.filter((k) => !ReportsState.S.parcels[k]);
}

export function reportCellValue(cell) {
  if (cell == null) return "";
  if (typeof cell !== "object") return cell;
  return cell.n ?? cell.text ?? cell.kase ?? "";
}

export function scopedCurrentReportRows(services) {
  const res = ReportsState.S.rep?.res;
  if (!res) return [];
  const rows = orderedRows(res, validSort(ReportsState.S.tableSort, ReportsState.S.screen), (message) => {
    ReportsState.S.reportNotice = message;
    services.A11Y.notify(message);
  });
  return [res.cols, ...rows.map(({ row }) => (row.cells || row).map(reportCellValue)), ...(res.total ? [res.total.map(reportCellValue)] : [])];
}

export function scopedExportReportCSV(services) {
  if (!ReportsState.S.rep) return;
  downloadText("Madison-" + ReportsState.S.screen + ".csv", csvText(scopedCurrentReportRows(services)), "text/csv");
}

export function humanCorrectionValue(value) {
  if (value === undefined || value === null) return "Not recorded";
  if (Array.isArray(value)) return value.map(humanCorrectionValue).join("; ");
  if (typeof value === "object")
    return Object.entries(value)
      .map(([key, v]) => key.replace(/([a-z])([A-Z])/g, "$1 $2") + ": " + humanCorrectionValue(v))
      .join("; ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}
