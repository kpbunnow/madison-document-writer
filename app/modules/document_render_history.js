// Printed history: item history notes and referral history.
import { esc } from "./presentation_format.js";
import { OC_WORD } from "./document_types.js";

export function renderHistoryNotes(services, d, it) {
  return services
    .documentItemHistory(d, it)
    .filter((x) => x.note)
    .slice()
    .sort((a, b) => String(a.on || "").localeCompare(String(b.on || "")))
    .map(
      (x) =>
        '<div class="it-note" data-history-note style="display:block"><span class="it-note-h">Inspector\'s note &middot; ' +
        esc(services.validISO(x.on) ? services.fmtDate(x.on) : "Date unavailable") +
        "</span>" +
        esc(x.note) +
        "</div>",
    )
    .join("");
}

export const referralDate = (services, on) => (services.validISO(on) ? services.fmtDate(on) : "Date unavailable");

// Whole days between the first observation and correction (or the latest visit); null when the dates do not support it.
export function referralDaysOutstanding(services, history, it) {
  const dates = history.map((x) => x.on),
    end = it.done ? it.doneOn : dates.at(-1),
    start = dates[0];
  const valid =
    dates.length &&
    dates.every(services.validISO) &&
    services.validISO(end) &&
    end >= start &&
    (!it.done || history.some((x) => x.oc === "corrected" && x.on === end));
  return valid ? (Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000 : null;
}

export function referralOutcomeWord(d, x) {
  return x.oc === "initial" ? "First observed" : d.authoringVersion >= 15 && x.oc === "corrected" ? "CORRECTED" : OC_WORD[x.oc] || x.oc;
}

export function referralEntryHTML(services, d, x) {
  return (
    "<span><b>" +
    esc(referralDate(services, x.on)) +
    "</b><em>" +
    esc(referralOutcomeWord(d, x)) +
    "</em>" +
    (x.cit ? "<i>Citation " + esc(x.cit) + "</i>" : "") +
    // R62: authoring-16 notes print under the violation, not in the history column.
    (x.note && d.authoringVersion < 16 ? "<em>Note: " + esc(x.note) + "</em>" : "") +
    "</span>"
  );
}

// A correction the history does not show as an observation (always before authoring 15).
export function referralCorrectionHTML(services, d, it, history) {
  if (!(it.done && !it.withdrawn && (d.authoringVersion < 15 || !history.some((x) => x.oc === "corrected" && x.on === it.doneOn)))) return "";
  return d.authoringVersion >= 15
    ? "<span><b>" + esc(referralDate(services, it.doneOn)) + "</b><em>CORRECTED</em><em>Correction observation unavailable</em></span>"
    : '<span class="done-note"><strong>Corrected</strong>' + esc(referralDate(services, it.doneOn)) + "</span>";
}

export function renderReferralHistory(services, d, it) {
  const history = services
    .documentItemHistory(d, it)
    .slice()
    .sort((a, b) => String(a.on || "").localeCompare(String(b.on || "")));
  const days = referralDaysOutstanding(services, history, it);
  return (
    '<span class="visit-list" style="white-space:normal;overflow-wrap:anywhere">' +
    (history.length ? history.map((x) => referralEntryHTML(services, d, x)).join("") : "<span>Inspection history unavailable</span>") +
    referralCorrectionHTML(services, d, it, history) +
    "<span><strong>Days Outstanding: " +
    (it.withdrawn || days === null ? "Unavailable" : days) +
    "</strong></span></span>"
  );
}
