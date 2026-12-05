// Report case detail: table header and body, timeline, owner, metadata, violation rows and map coverage.
import { html as screen, raw } from "./screen_html.js";
import { recordDay, SUMMARY_DIR } from "../assets/shared.js";
import { ReportsState } from "./state.js";

export function reportTableHeaderHTML(services, res, sort, isNum) {
  return res.cols
    .map(
      (h, ci) =>
        screen`<th scope="col" aria-sort="${raw(sort?.ci === ci ? (sort.dir === 1 ? "ascending" : "descending") : "none")}" class="${raw(isNum(ci) ? "n" : "")}"><button class="sort-button" data-report-sort="${String(ci)}">${raw(services.esc(h))}${raw(sort?.ci === ci ? (sort.dir === 1 ? " ↑" : " ↓") : "")}</button></th>`,
    )
    .join("");
}

export function reportTableBodyHTML(rows, sel, cellsOf, cellHTML, max) {
  return rows
    .map(
      ({ row, ri }) =>
        screen`<tr class="${raw(row.dim ? "dim" : "")}${raw(sel && sel.split(":")[0] === String(ri) ? " sel" : "")}">${raw(
          cellsOf(row)
            .map((x, ci) => {
              const cell = cellHTML(x, ri, ci, max[ci], false);
              return ci === 0 ? cell.replace("<td", '<th scope="row"').replace("</td>", "</th>") : cell;
            })
            .join(""),
        )}</tr>`,
    )
    .join("");
}

export function reportCaseTimeline(services, c) {
  return c.documents
    .map((d) => ({
      d: d.effectiveFrom || d.issued,
      t: screen`<span class="${raw(d.void ? "void" : "")}">${raw(services.esc(d.label))}${raw(d.revision ? " · revision " + services.esc(d.revision.number) : "")}</span>${raw(d.superseded ? " (replaced)" : "")}${raw(d.revision ? " — " + services.esc(d.revision.reason) : "")}${raw(d.void ? " (void" + (d.voidReason ? ": " + services.esc(d.voidReason) : "") + ")" : "")}${raw(d.by ? screen` <span class="small">${raw(services.esc(d.by))}</span>` : "")}`,
    }))
    .concat(c.documents.flatMap((d) => (d.annotations || []).map((n) => ({ d: recordDay(n.at), t: "Record note: " + services.esc(n.text) }))))
    .concat(
      c.visits.map((v) => ({
        d: v.date,
        t: screen`Reinspection${raw(v.inspector ? screen` <span class="small">${raw(services.esc(v.inspector))}</span>` : "")}`,
      })),
    )
    .sort((a, b) => (a.d === b.d ? 0 : a.d < b.d ? -1 : 1));
}

export const reportParcelNote = (c) => (c.parcelKey && !c.located && c.looked ? ' <span class="small">(not on the city layer)</span>' : "");

export function reportAlderNote(services, c) {
  return c.alderAtOpen && c.alderAtOpen !== c.alderNow
    ? screen` <span class="small">(was ${raw(services.esc(c.alderAtOpen))} when opened)</span>`
    : "";
}

export function reportOwnerHTML(services, c) {
  return c.ownerKey
    ? screen`<button class="linkish" data-owner="${raw(services.esc(c.ownerKey))}">${raw(services.esc(c.owner || "—"))}</button>`
    : services.esc(c.owner || "—");
}

export function reportCaseMetadataHTML(services, c) {
  return screen`<div class="cc-meta">
      <div><span>Parcel</span>${raw(services.esc(c.parcel || "—"))}${raw(reportParcelNote(c))}</div>
      <div><span>Alder district</span>${raw(services.esc(c.alderNow || "—"))}${raw(reportAlderNote(services, c))}</div>
      <div><span>ZIP</span>${raw(services.esc(c.zip || "—"))}</div>
      <div><span>Building district</span>${raw(services.esc(c.building || "—"))}</div>
      <div><span>Inspector</span>${raw(services.esc(c.inspector || "—"))}</div>
      <div><span>Opened</span>${raw(services.esc(services.fmtDate(c.opened)))}</div>
      <div><span>Closed</span>${raw(services.esc(services.fmtDate(c.closedOn)))}</div>
      <div><span>Owner</span>${raw(reportOwnerHTML(services, c))}</div>
      <div><span>Mailing address</span>${raw(services.esc(c.ownerAddr.join(", ") || "—"))}</div>
    </div>
    `;
}

export function reportCaseViolationRowsHTML(services, c, outc) {
  return c.violations
    .map((v) => {
      const cits = c.citations.filter((x) => x.no === v.no);
      return screen`<tr><td class="n">${raw(services.esc(v.no))}</td><td>${raw(services.esc(v.title))}<div class="muted">${raw(services.esc(v.sections.join(", ")))}</div></td><td>${raw(services.esc(v.typeLabel))}</td>
        <td>${raw(
          v.withdrawn
            ? "Withdrawn — entered in error"
            : v.done
              ? "Corrected " + services.esc(services.fmtDate(v.doneOn))
              : v.citationClosedOn
                ? "Closed by citation " + services.esc(services.fmtDate(v.citationClosedOn))
                : v.lastOutcome
                  ? services.esc(outc[v.lastOutcome] || v.lastOutcome)
                  : "Open",
        )}</td><td class="n">${String(services.fmtNum(v.visits))}</td>
        <td>${raw(
          cits
            .map(
              (x) =>
                screen`${raw(services.esc(x.num))} <span class="muted">${raw(services.esc(services.fmtDate(x.issued)))}, ${raw(services.esc(x.ordinance))}, ${raw(services.esc(services.fmtMoney(x.amount)))}</span>`,
            )
            .join("<br>") || "—",
        )}</td></tr>`;
    })
    .join("");
}

export function reportCoverageListHTML(services, l) {
  return l.length
    ? screen`<ul class="list" tabindex="0" aria-label="Reported files or cases">${raw(l.map((s) => screen`<li>${raw(services.esc(s))}</li>`).join(""))}</ul>`
    : "";
}

export function unlocatedReportCaseReason(c) {
  return !c.parcel
    ? "no parcel on the case"
    : !c.parcelKey
      ? "parcel " + c.parcel + " is not 12 digits"
      : c.looked
        ? "parcel " + c.parcel + " is not on the city parcel layer"
        : "parcel " + c.parcel + " has not been looked up yet";
}

export function reportCoverageRowsHTML(services, x, M, unlocated, li, why) {
  return screen`<li><b>${String(services.plural(x.summaries.length, "case summary", "case summaries"))}</b> from ${raw(services.esc(x.caseDir))}\\${raw(services.esc(SUMMARY_DIR))}, read ${raw(services.esc(services.fmtDate(String(x.readAt).slice(0, 10))))} ${raw(services.esc(String(x.readAt).slice(11, 16)))}.
        ${String(services.fmtNum(M.cases.length - M.counted.length))} of them have no issued notice yet and are not counted.</li>
      <li><b>${String(services.plural(x.missing.length, "case file"))} with no summary.</b> ${raw(x.missing.length ? "Rebuild the reporting index in Writer using the steps above." : "")}${raw(li(x.missing))}</li>
      <li><b>${String(services.plural(x.stale.length + M.versionStale.length, "stale summary", "stale summaries"))}.</b> Different from the exact case revision, missing its revision, or written in an earlier summary format. Excluded from current totals; rebuild the reporting index in Writer.${raw(li(x.stale.concat(M.versionStale.map((n) => n + " (earlier summary format)"))))}</li>
      ${raw(
        x.unreadable.length
          ? screen`<li><b>${String(services.plural(x.unreadable.length, "unreadable summary", "unreadable summaries"))}.</b>${raw(li(x.unreadable))}</li>`
          : "",
      )}${raw(
        (x.mismatched || []).length
          ? screen`<li><b>${String(services.plural(x.mismatched.length, "summary", "summaries"))} not matching the verified case.</b> The summary names the current case revision, but its reported facts differ from that case. Excluded from totals, tables and exports; rebuild the reporting index in Writer. Rebuilding rewrites only the summary, never the case or its history.${raw(li(x.mismatched))}</li>`
          : "",
      )}
      <li><b>${String(services.plural(unlocated.length, "case"))} not located on the map.</b>${raw(li(unlocated.map((c) => c.number + ", " + c.address + ": " + why(c))))}</li>
      ${raw(ReportsState.S.parcelNote ? screen`<li><b>Parcel lookup.</b> ${raw(services.esc(ReportsState.S.parcelNote))}</li>` : "")}
      `;
}

export function reportOutlineCoverageHTML(services, a, M) {
  return screen`<li><b>District outlines:</b> ${raw(
    a.districts
      ? M.distField
        ? "loaded" +
          (a.districtsDate ? " (file dated " + services.esc(services.fmtDate(a.districtsDate)) + ")" : "") +
          "; the district number is read from the " +
          services.esc(M.distField) +
          " field"
        : "loaded, but no field reads as a district number, so districts are not shaded"
      : "not available",
  )}.
        <b>ZIP outlines:</b> ${raw(
          a.zips
            ? M.zipField
              ? "loaded; used for cases whose ZIP was not imported from Accela"
              : "loaded, but no field reads as a ZIP code"
            : "not provided (optional)",
        )}.
        ${raw((a.notes || []).map((n) => screen`<div class="small" style="margin-top:6px">${raw(services.esc(n))}</div>`).join(""))}</li>`;
}
