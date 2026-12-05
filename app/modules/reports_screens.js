import { createSpreadsheetSheet } from "./report_spreadsheet_sheet.js";
import { reportsScreenCellHTML, reportsScreenTablePanel, reportsScreenDrillPanel, reportsScreenCaseTable } from "./reports_screens_table.js";
import {
  reportsScreenPropertyHits,
  reportsScreenOpenCase,
  reportsScreenPropertyView,
  reportsScreenCaseCard,
  reportsScreenOwnerView,
  reportsScreenDataView,
} from "./reports_screens_views.js";
import { reportsScreenMapPanel, reportsScreenDrawMap, reportsScreenToggleArea } from "./reports_screens_map.js";
import {
  reportsScreenShell,
  reportsScreenScreenFrame,
  reportsScreenReportActions,
  reportsScreenTopbar,
  reportsScreenFiltersBar,
  reportsScreenFreshness,
  reportsScreenReportScreen,
  reportsScreenFilterSummary,
} from "./reports_screens_frame.js";
import {
  reportsScreenCrc32,
  reportsScreenZipStore,
  reportsScreenColName,
  reportsScreenSheetName,
  reportsScreenExportSheets,
  reportsScreenWorkbook,
  reportsScreenExportWorkbook,
} from "./reports_screens_workbook.js";

export function createReportsScreens(services) {
  const sheetXml = createSpreadsheetSheet({
    get facts() {
      return services.facts;
    },
    get exports() {
      return services.exports;
    },
  });

  return {
    shell: (...args) => reportsScreenShell(services, ...args),
    screenFrame: (...args) => reportsScreenScreenFrame(services, ...args),
    reportActions: (...args) => reportsScreenReportActions(services, ...args),
    topbar: (...args) => reportsScreenTopbar(services, ...args),
    filtersBar: (...args) => reportsScreenFiltersBar(services, ...args),
    freshness: (...args) => reportsScreenFreshness(services, ...args),
    reportScreen: (...args) => reportsScreenReportScreen(services, ...args),
    filterSummary: (...args) => reportsScreenFilterSummary(services, ...args),
    cellHTML: (...args) => reportsScreenCellHTML(services, ...args),
    tablePanel: (...args) => reportsScreenTablePanel(services, ...args),
    drillPanel: (...args) => reportsScreenDrillPanel(services, ...args),
    caseTable: (...args) => reportsScreenCaseTable(services, ...args),
    mapPanel: (...args) => reportsScreenMapPanel(services, ...args),
    drawMap: (...args) => reportsScreenDrawMap(services, ...args),
    propertyHits: (...args) => reportsScreenPropertyHits(services, ...args),
    openCase: (...args) => reportsScreenOpenCase(services, ...args),
    propertyView: (...args) => reportsScreenPropertyView(services, ...args),
    caseCard: (...args) => reportsScreenCaseCard(services, ...args),
    ownerView: (...args) => reportsScreenOwnerView(services, ...args),
    dataView: (...args) => reportsScreenDataView(services, ...args),
    crc32: (...args) => reportsScreenCrc32(services, ...args),
    zipStore: (...args) => reportsScreenZipStore(services, ...args),
    colName: (...args) => reportsScreenColName(services, ...args),
    sheetXml,
    sheetName: (...args) => reportsScreenSheetName(services, ...args),
    workbook: (sheets) => reportsScreenWorkbook(services, sheetXml, sheets),
    exportSheets: (...args) => reportsScreenExportSheets(services, ...args),
    exportWorkbook: () => reportsScreenExportWorkbook(services, sheetXml),
    toggleArea: (...args) => reportsScreenToggleArea(services, ...args),
  };
}
