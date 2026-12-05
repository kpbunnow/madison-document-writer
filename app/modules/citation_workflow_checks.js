// Citation checks: due dates, wording, notice library, charges, issue dates, schedules and item authoring.
import { distinctDues, dueItems, itemLibraryKey } from "./document_rules.js";
import { dueDateSpacingConflicts } from "./deadline_assignment.js";
import { checkTarget, itemSelector, countBlanks } from "./presentation_format.js";
import { canonicalOrdinance } from "./citation_policy.js";
import { depositFault, depositRequestEntry, isDepositComplete } from "./citation_workflow_deposits.js";
import { validISO, parseTime } from "./calendar.js";
import { inspAt } from "./inspection_facts.js";
import { docCase, correctionSource } from "./writer_queries.js";
import { recordDay } from "../assets/shared.js";
import { ownValue } from "./record_values.js";

export function dueDateChecks(services, d, out, check) {
  if (["notice", "extension", "citation"].includes(d.type))
    check(distinctDues(dueItems(d)).length <= 3, "Use no more than three distinct due dates for outstanding items.");
  if (["notice", "extension", "citation"].includes(d.type)) {
    const close = dueDateSpacingConflicts(dueItems(d)).filter(
      (pair) => !d.correction || pair.items.some((i) => !services.unchangedCorrectionValue(d, i.id, "due")),
    );
    const items = [...new Map(close.flatMap((pair) => pair.items).map((i) => [i.id, i])).values()];
    out.push({
      ok: close.length === 0,
      t: close.length ? "Keep distinct due dates at least seven days apart." : "Distinct due dates are at least seven days apart.",
      ...(items.length ? { targets: items.map((i) => checkTarget(itemSelector(i.id, "due"), "Item " + i.no + " · due date")) } : {}),
    });
  }
}

/* An entry may be added more than once (owner direction 2026-11-10). Copies that still read word for word alike are only
   a warning, so the owner can tell them apart. */
export const sameWording = (i) =>
  JSON.stringify([
    itemLibraryKey(i),
    String(i.group || ""),
    (i.sections || []).join(";"),
    String(i.text || "")
      .replace(/\s+/g, " ")
      .trim(),
  ]);

export function noticeLibraryCheck(d, out) {
  if (d.type !== "notice" || d.correction) return;
  const seen = new Map(),
    alike = [];
  for (const i of d.items.filter((x) => itemLibraryKey(x) && !x.withdrawn)) {
    const first = seen.get(sameWording(i));
    if (first) alike.push([first, i]);
    else seen.set(sameWording(i), i);
  }
  for (const [first, copy] of alike)
    out.push({
      ok: false,
      soft: true,
      t:
        "Items " +
        first.no +
        " and " +
        copy.no +
        " repeat the same language word for word. Add a location or edit one so the owner can tell them apart.",
    });
}

export function chargeChecks(services, d, i, c, prefix, check) {
  check(
    !c.mandatoryAppearance,
    prefix +
      "mandatory-appearance citations need division-approved defendant instructions. Your draft is retained; ask the division to approve the wording before issuance.",
    ["ord"],
  );
  check(!i.done, prefix + "only outstanding violations may be cited.");
  const unchosen = services.choosesCharge(i) && !String(c.ord || "").trim();
  check(
    !unchosen && !!canonicalOrdinance(c.ord),
    prefix + (unchosen ? "choose the charged ordinance from its sections." : "enter one complete ordinance number, not a list of sections."),
    ["ord"],
  );
  check(
    !services.citationPricing.chargeFault(d, i, c),
    prefix + (services.citationPricing.chargeFault(d, i, c) || "charge matches the current item."),
    ["ord", "differentChargeSource"],
  );
  check(
    !["desc", "comment", "statute", "deptId"].some((k) => countBlanks(String(c[k] || ""))),
    prefix + "complete all placeholder details in the citation fields.",
    ["desc", "comment"],
  );
  check(!depositFault(services, c, d, i), prefix + (depositFault(services, c, d, i) || "deposit and its basis agree."), chargeDepositFields(c));
}

// The fields a deposit check points to: the method, the charge, the amount or base for the method, and its source.
export function chargeDepositFields(c) {
  return [
    "depositMode",
    "ord",
    ...(c.depositMode === "total" ? ["amount"] : c.depositMode === "base" ? ["base", "cc"] : []),
    ...(c.depositMode && c.depositMode !== "schedule" ? ["depositSource"] : []),
  ];
}

// The violation is dated from the case's initial inspection through issuance.
export function violationDateInRange(d, c) {
  return (
    validISO(c.violDate || inspAt(d).date) &&
    (c.violDate || inspAt(d).date) >= (docCase(d).date || "") &&
    (c.violDate || inspAt(d).date) <= (c.issued || "")
  );
}

// A correction keeps the original action date; otherwise the mailed date (from authoring 9, a revision's action date).
export function expectedIssueDate(d) {
  if (d.correction) return d.correction.actionDate;
  return d.authoringVersion >= 9 ? d.revision?.actionDate || d.mailed : d.mailed;
}

export const issueDateMessage = (d) =>
  d.correction ? "the issue date must match the original action date used in reports." : "the issue date must match this document’s mailed date.";

export function scheduleChecks(services, d, c, prefix, check) {
  check(!!parseTime(c.courtTime), prefix + "enter a valid court time in Citation review.", ["courtTime"]);
  check(!!parseTime(c.violTime || inspAt(d).time), prefix + "enter the inspection/violation time.", ["violTime"]);
  check(violationDateInRange(d, c), prefix + "the violation date must be on or before issuance.", ["violDate"]);
  check(validISO(c.issued) && c.issued <= recordDay(services.today), prefix + "the issue date must be no later than today.", ["issued"]);
  check(validISO(c.issued) && c.issued === expectedIssueDate(d), prefix + issueDateMessage(d), ["issued"]);
  check(validISO(c.courtDate) && c.courtDate > c.issued, prefix + "the court date must follow issuance.", ["courtDate"]);
}

export function itemAuthoringChecks(services, d, i, out, collect) {
  const c = ownValue(d.cits, i.id) || {},
    prefix = "Citation for item " + i.no + ": ",
    old = correctionSource(d),
    original = old && ownValue(old.cits, i.id);
  collect.target(i);
  const request = ownValue(d.depositRequests, i.id);
  if (request) {
    out.push(depositRequestEntry(services, i, request, prefix));
    return;
  }
  chargeChecks(services, d, i, c, prefix, collect.check);
  scheduleChecks(services, d, c, prefix, collect.check);
  collect.check(/^[A-Za-z0-9-]+$/.test(c.num || ""), prefix + "use a citation number containing letters, numbers or hyphens.", ["num"]);
  if (original) collect.check(c.num === original.num, prefix + "a correction retains the original citation number.", ["num"]);
}

export function citationDocumentChecks(services, d, out, collect) {
  if (d.type !== "citation") return;
  collect.check(isDepositComplete(services, d), "Citation needs deposit. Complete the required deposit step.");
  collect.check(!services.citationPricing.historyFault(d), services.citationPricing.historyFault(d) || "Shared citation history has been checked.");
  d.items.filter((i) => i.cite && !i.withdrawn).forEach((i) => itemAuthoringChecks(services, d, i, out, collect));
}
