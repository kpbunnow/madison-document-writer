// Report tables: cells, counts, bars, totals, column facts, drill-down and case tables.
import { html as screen, raw } from "./screen_html.js";
import { ReportsState } from "./state.js";
import { validSort, orderedRows } from "./report_presentation.js";
import { reportTableHeaderHTML, reportTableBodyHTML } from "./reports_screens_case.js";

export function reportsScreenCellHTML(services, x, ri, ci, max, isTotal) {
  if (x == null) return "<td></td>";
  if (typeof x === "string") return screen`<td>${raw(services.esc(x))}</td>`;
  if (x.kase)
    return screen`<td><button class="linkish" data-case="${raw(services.esc(x.kase))}">${raw(services.esc(x.kase))}</button> <button class="linkish" data-writer="${raw(services.esc(x.kase))}">Open case in Writer</button></td>`;
  if (x.owner !== undefined) return reportOwnerCellHTML(services, x);
  return reportCountCellHTML(services, x, ri, ci, max, isTotal);
}

export function reportOwnerCellHTML(services, x) {
  return screen`<td>${raw(
    x.owner
      ? screen`<button class="linkish" data-owner="${raw(services.esc(x.owner))}">${raw(services.esc(x.text || "—"))}</button>`
      : services.esc(x.text || "—"),
  )}</td>`;
}

export function reportCellText(services, x) {
  if (x.fmt === "days") return services.fmtDays(x.n);
  return x.fmt === "money" ? services.fmtMoney(x.n) : services.fmtNum(x.n);
}

// The bar behind a count scales against the largest count in its column.
export function reportCellBar(x, max, isTotal) {
  return !isTotal && x.fmt === "int" && max > 0 && x.n > 0 ? ` bar" style="background-size:${Math.max(3, Math.round((x.n / max) * 100))}% 70%` : "";
}

export function reportCountCellHTML(services, x, ri, ci, max, isTotal) {
  const txt = reportCellText(services, x);
  const bar = reportCellBar(x, max, isTotal);
  const inner =
    x.ids && x.ids.length && x.n
      ? screen`<button data-drill="${String(ri)}:${String(ci)}" aria-label="${raw(services.esc(txt))}, show the cases">${raw(services.esc(txt))}</button>`
      : services.esc(txt);
  return screen`<td class="n${raw(x.n ? "" : " zero")}${raw(bar)}">${raw(inner)}</td>`;
}

export function reportsScreenTablePanel(services, res, dateTxt) {
  if (!res.rows.length)
    return screen`<div class="empty">Nothing matches ${raw(services.esc(dateTxt.charAt(0).toLowerCase() + dateTxt.slice(1)))}${raw(services.activeFilters() ? " with these filters" : "")}.</div>`;
  const cellsOf = (row) => row.cells || row;
  const { numeric, max } = reportColumnFacts(res, cellsOf);
  const isNum = (ci) => numeric[ci];
  const sel = ReportsState.S.drill && ReportsState.S.drill.at,
    sort = validSort(ReportsState.S.tableSort, ReportsState.S.screen);
  const rows = orderedRows(res, sort, (message) => {
    ReportsState.S.reportNotice = message;
    services.A11Y.notify(message);
  });
  return screen`<div class="tw"><table class="rep"><caption class="sr-only">${raw(services.esc(ReportsState.S.rep?.r?.label || "Report"))} · ${raw(services.esc(dateTxt))}</caption><thead><tr>${raw(reportTableHeaderHTML(services, res, sort, isNum))}</tr></thead><tbody>
    ${raw(reportTableBodyHTML(rows, sel, cellsOf, (...args) => reportsScreenCellHTML(services, ...args), max))}
    ${raw(reportTotalRowHTML(services, res))}
  </tbody></table></div>${raw(res.note ? screen`<div class="panel-b small">${raw(services.esc(res.note))}</div>` : "")}`;
}

export function reportTotalRowHTML(services, res) {
  return res.total
    ? screen`<tr class="total">${raw(res.total.map((x, ci) => reportsScreenCellHTML(services, x, "t", ci, 0, true)).join(""))}</tr>`
    : "";
}

// Inspect each cell once for both presentation facts; never retain facts across renders.
export function reportColumnFacts(res, cellsOf) {
  const numeric = res.cols.map(() => false),
    max = res.cols.map(() => 0);
  for (const row of res.rows) {
    const cells = cellsOf(row);
    for (let ci = 0; ci < res.cols.length; ci++) {
      const cell = cells[ci];
      if (cell && typeof cell === "object" && cell.fmt) numeric[ci] = true;
      max[ci] = Math.max(max[ci], cell && cell.fmt === "int" ? cell.n || 0 : 0);
    }
  }
  return { numeric, max };
}

export function reportsScreenDrillPanel(services) {
  const d = ReportsState.S.drill,
    list = d.ids.map((n) => ReportsState.S.M.byNo[n]).filter(Boolean);
  return screen`<div class="panel" id="drill"><div class="panel-h"><div><h2>${raw(services.esc(d.title))}</h2><div class="sub">${String(services.plural(list.length, "case"))}</div></div>
    <button class="btn" data-act="closeDrill">Close</button></div>${raw(reportsScreenCaseTable(services, list))}</div>`;
}

export function reportsScreenCaseTable(services, list) {
  return screen`<div class="tw"><table class="rep"><thead><tr><th>Case</th><th>Address</th><th>Area</th><th>Status</th><th>Opened</th><th>Inspector</th><th>Owner</th><th>Integrity</th></tr></thead><tbody>
    ${raw(
      list
        .map(
          (c) =>
            screen`<tr><td><button class="linkish" data-case="${raw(services.esc(c.number))}">${raw(services.esc(c.number))}</button> <button class="linkish" data-writer="${raw(services.esc(c.number))}">Open case in Writer</button></td><td>${raw(services.esc(c.address))}</td>
      <td>${raw(services.esc(services.facts.areaLabel(services.facts.areaKey(c))))}</td><td><span class="st st-${raw(services.esc(c.status))}">${raw(services.esc(c.status))}</span></td><td class="n">${raw(services.esc(services.fmtDate(c.opened)))}</td>
      <td>${raw(services.esc(c.inspector))}</td><td>${raw(
        c.ownerKey
          ? screen`<button class="linkish" data-owner="${raw(services.esc(c.ownerKey))}">${raw(services.esc(c.owner))}</button>`
          : services.esc(c.owner),
      )}</td><td>${raw(services.esc(c.integrity?.label || "Shared integrity not checked"))}</td></tr>`,
        )
        .join(""),
    )}
  </tbody></table></div>`;
}
