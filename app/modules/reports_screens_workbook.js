// Report workbook: the zip store, sheet names and the exported workbook.
import { spreadsheetColumnName } from "./report_spreadsheet_sheet.js";
import { ReportsState } from "./state.js";
import {
  reportExportCaseRows,
  reportExportViolationRows,
  reportExportVisitRows,
  reportExportCitationRows,
  reportExportReferralRows,
  reportExportAboutRows,
  reportExportCorrectionRows,
  appendNumberedReportSheets,
  workbookContentTypesXML,
  workbookManifestXML,
  workbookRelationshipsXML,
} from "./reports_screens_export.js";
import { reportsScreenFilterSummary } from "./reports_screens_frame.js";

export function reportsScreenCrc32(services, u) {
  let c = 0xffffffff;
  for (let i = 0; i < u.length; i++) c = services.exports.CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function reportsScreenZipStore(services, files) {
  const enc = new TextEncoder(),
    parts = [],
    central = [];
  let off = 0;
  files.forEach((f) => {
    const nm = enc.encode(f.name),
      d = typeof f.data === "string" ? enc.encode(f.data) : f.data,
      crc = reportsScreenCrc32(services, d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true);
    h.setUint16(10, 0, true);
    h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, d.length, true);
    h.setUint32(22, d.length, true);
    h.setUint16(26, nm.length, true);
    h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, 0, true);
    c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, d.length, true);
    c.setUint32(24, d.length, true);
    c.setUint16(28, nm.length, true);
    c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + d.length;
  });
  const size = central.reduce((n, p) => n + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, off, true);
  const all = parts.concat(central, [new Uint8Array(e.buffer)]);
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let o = 0;
  all.forEach((p) => {
    out.set(p, o);
    o += p.length;
  });
  return out;
}

export function reportsScreenColName(services, i) {
  return spreadsheetColumnName(i);
}

export function reportsScreenSheetName(services, s, used) {
  let n =
    String(s)
      .replace(/[\[\]:*?\/\\]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 31) || "Sheet";
  const b = n;
  let i = 2;
  while (used[n.toLowerCase()]) {
    n = b.slice(0, 28) + " " + i++;
  }
  used[n.toLowerCase()] = 1;
  return n;
}

export function reportsScreenExportSheets(services) {
  const M = ReportsState.S.M,
    F = ReportsState.S.F;
  const cases = M.counted.filter((c) => services.facts.caseOk(c, F) && services.facts.inPeriod(c.opened, F));
  const A = (c) => services.facts.areaLabel(services.facts.areaKey(c));
  const casesRows = reportExportCaseRows(services, cases);
  const vRows = reportExportViolationRows(services, cases, F, A);
  const visitRows = reportExportVisitRows(services, cases, A);
  const citRows = reportExportCitationRows(services, M, F, A);
  const refRows = reportExportReferralRows(services, M, F, A);
  const about = reportExportAboutRows(services, M, F, cases, (...args) => reportsScreenFilterSummary(services, ...args));
  const correctionRows = reportExportCorrectionRows(services, M, F);
  const sheets = [
    {
      name: "About",
      rows: about,
      opt: { boldRows: [0, about.findIndex((r) => r[0] === "Definitions"), about.findIndex((r) => r[0] === "Sheet scope")] },
    },
    { name: "Cases", rows: casesRows, opt: { header: true } },
    { name: "Violations", rows: vRows, opt: { header: true } },
    { name: "Visits", rows: visitRows, opt: { header: true } },
    { name: "Citations", rows: citRows, opt: { header: true } },
    { name: "Referrals", rows: refRows, opt: { header: true } },
    { name: "Corrections", rows: correctionRows, opt: { header: true } },
  ];
  appendNumberedReportSheets(services, M, F, sheets);
  return sheets;
}

export function reportsScreenWorkbook(services, sheetXml, sheets) {
  const used = {},
    named = sheets.map((s) => Object.assign({}, s, { name: reportsScreenSheetName(services, s.name, used) }));
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = [
    {
      name: "[Content_Types].xml",
      data: workbookContentTypesXML(named, x),
    },
    {
      name: "_rels/.rels",
      data:
        x +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    },
    {
      name: "xl/workbook.xml",
      data: workbookManifestXML(services, named, x),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: workbookRelationshipsXML(named, x),
    },
    { name: "xl/styles.xml", data: services.exports.STYLES },
  ].concat(named.map((s, i) => ({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: sheetXml(s.rows, s.opt) })));
  return { bytes: reportsScreenZipStore(services, files), names: named.map((s) => s.name) };
}

export function reportsScreenExportWorkbook(services, sheetXml) {
  if (ReportsState.S.F.from > ReportsState.S.F.to) {
    alert("Choose a start date on or before the end date.");
    return null;
  }
  const wb = reportsScreenWorkbook(services, sheetXml, reportsScreenExportSheets(services));
  const blob = new Blob([wb.bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "Building Inspection reports " + services.iso(new Date()) + ".xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return wb;
}
