// Readiness targets: which fields each readiness rule points to, and the compliance, citation and inspection rule tables.
import { violatorActive, defendantName } from "./mailing_rules.js";
import { docCase, docInsp } from "./writer_queries.js";
import { checkTarget, countBlanks, esc, citSelector } from "./presentation_format.js";
import { itemTargets, readinessRows } from "./document_readiness_rules.js";
import { citationOnlyItem } from "./citation_disposition.js";
import { validISO, daysBetween, parseTime } from "./calendar.js";
import { recordDay, normParcel } from "../assets/shared.js";
import { caseNumberAllowed } from "./case_records.js";
import { inspAt } from "./inspection_facts.js";

/* The mailing block is edited on the document, or in Recipients when it comes from the Violator contact. */
export const mailingTarget = ({ d }) =>
  violatorActive(docCase(d)) ? [checkTarget("#btn-cc", "Recipients")] : [checkTarget('[data-case="ownerBlock"]', "Mailing block")];

export const baseTargetRules = [
  mailingTarget,
  mailingTarget,
  () => [checkTarget("#btn-add-top", "Violation Items")],
  ({ live }) =>
    itemTargets(
      live.filter((i) => countBlanks(i.text)),
      "text",
    ),
  ({ live }) =>
    itemTargets(
      live.filter((i) => !i.due && !citationOnlyItem(i)),
      "due",
    ),
  ({ live, services, d }) =>
    itemTargets(
      live.filter(
        (i) => i.due && validISO(i.due) && !services.unchangedCorrectionValue(d, i.id, "due") && daysBetween(recordDay(services.today), i.due) < 1,
      ),
      "due",
    ),
  ({ live }) =>
    itemTargets(
      live.filter((i) => i.due && !validISO(i.due)),
      "due",
    ),
  ({ live }) =>
    itemTargets(
      live.filter((i) => !i.sections.length),
      "sections",
    ),
  ({ live, services }) =>
    live.filter(services.catalogDraftBlocked).map((i) => checkTarget('[data-nav="library"]', "Review catalog for item " + i.no, "catalog")),
  ({ live, services, d }) =>
    itemTargets(
      live.filter((i) => i.due && !services.unchangedCorrectionValue(d, i.id, "due") && daysBetween(recordDay(services.today), i.due) > 180),
      "due",
    ),
  ({ live, services }) =>
    itemTargets(
      live.filter((i) => i.due && daysBetween(recordDay(services.today), i.due) > 0 && daysBetween(recordDay(services.today), i.due) < 7),
      "due",
    ),
];

export function recipientReadiness({ services, d }) {
  const recipientProblem = services.validateAndStandardizeAddresses(docCase(d), false, false);
  return {
    ok: !recipientProblem,
    t: recipientProblem ? recipientProblem.message : "Copy and registered-agent addresses are complete",
    targets: recipientProblem
      ? [checkTarget("#btn-cc", "Recipients", "recipient:" + recipientProblem.scope + ":" + recipientProblem.index + ":" + recipientProblem.field)]
      : [],
  };
}

export const complianceReadinessRules = [
  {
    id: "corrected-items",
    ok: ({ notAllDone }) => notAllDone === 0,
    message: ({ notAllDone }) =>
      notAllDone
        ? notAllDone + " item" + (notAllDone === 1 ? " is" : "s are") + " not marked corrected — a compliance letter closes every item"
        : "Every item is corrected",
  },
  {
    id: "compliance-dates",
    ok: ({ noComply }) => noComply === 0,
    message: ({ noComply }) =>
      noComply ? noComply + " item" + (noComply === 1 ? " has" : "s have") + " no date of compliance" : "Every item carries its date of compliance",
  },
];

export const citationReadinessRules = [
  {
    id: "cited-items",
    ok: ({ cited, d }) => cited.length > 0 || !!(d.correction && d.items.length && d.items.every((i) => i.withdrawn)),
    message: ({ cited }) => (cited.length ? cited.length + " item" + (cited.length === 1 ? "" : "s") + " cited" : "No item selected for citation"),
  },
  {
    id: "court-fields",
    ok: ({ citMissing }) => citMissing === 0,
    message: ({ citMissing }) =>
      citMissing
        ? citMissing + " court citation field" + (citMissing === 1 ? "" : "s") + " still blank (number, court date, amount, ordinance, description)"
        : "Court citation fields complete",
  },
  {
    id: "court-dates",
    ok: ({ citBad }) => citBad === 0,
    message: ({ citBad }) =>
      citBad ? citBad + " court date" + (citBad === 1 ? " is" : "s are") + " not a real date in the future" : "Court dates are in the future",
  },
  {
    id: "deposit",
    ok: ({ noBase }) => noBase === 0,
    message: ({ noBase }) =>
      noBase
        ? noBase +
          " citation" +
          (noBase === 1 ? " has" : "s have") +
          " an unresolved deposit — use Citation review to correct the ordinance or enter an approved deposit and its source"
        : "Deposit calculated for every citation",
  },
  {
    id: "badge",
    ok: ({ noBadge }) => noBadge === 0,
    message: ({ noBadge }) =>
      noBadge
        ? noBadge + " citation" + (noBadge === 1 ? " has" : "s have") + " no badge number in the I.D. No. field — enter it on each form"
        : "Officer I.D. number present",
  },
  {
    id: "agent",
    ok: ({ noAgent }) => !noAgent,
    message: ({ noAgent, d }) => (noAgent ? esc(defendantName(docCase(d))) + " is a company — " + noAgent : "Registered agent recorded"),
  },
];

export const citTargets = (items, fields) => items.flatMap((i) => fields.map((f) => checkTarget(citSelector(i.id, f), "Item " + i.no + " · " + f)));

export function missingCitationTargets({ cited, d }) {
  return cited.flatMap((i) =>
    ["num", "courtDate", "amount", "desc", "ord"]
      .filter((f) => !(f === "amount" && d.cits?.[i.id]?.mandatoryAppearance) && !String(((d.cits || {})[i.id] || {})[f] || "").trim())
      .map((f) => checkTarget(citSelector(i.id, f === "amount" ? "depositMode" : f), "Item " + i.no + " · " + f)),
  );
}

export function courtDateTargets({ cited, d, services }) {
  return citTargets(
    cited.filter((i) => {
      const c = (d.cits || {})[i.id] || {};
      return !validISO(c.courtDate) || (!services.unchangedCourtDate(d, i.id) && daysBetween(recordDay(services.today), c.courtDate) < 1);
    }),
    ["courtDate"],
  );
}

export function depositTargets({ cited, services, d }) {
  return citTargets(
    cited.filter((i) => services.citationDepositFault((d.cits || {})[i.id] || {})),
    ["depositMode", "ord"],
  );
}

export function badgeTargets({ cited, d }) {
  return citTargets(
    cited.filter((i) => !String(((d.cits || {})[i.id] || {}).deptId || "").trim()),
    ["deptId"],
  );
}

export function agentTargets({ noAgent }) {
  return noAgent ? [checkTarget("#btn-cc", "Recipients")] : [];
}

export const inspectionReadinessRules = [
  {
    id: "mailed-date",
    ok: ({ d }) => validISO(d.mailed),
    message: ({ d }) => (validISO(d.mailed) ? "Mailed date recorded" : "Enter a valid mailed date"),
  },
  {
    id: "case-identity",
    ok: ({ d }) => caseNumberAllowed(docCase(d)) && !!String(docCase(d).address || "").trim(),
    message: () => "Case number must use 3–80 letters, numbers or hyphens; property address is required",
  },
  { id: "inspector", ok: ({ d }) => !!docInsp(d).name, message: () => "Select the inspector signing this document" },
];

export function noticeParcelReadiness({ d }) {
  const pk = normParcel(docCase(d).parcel);
  return {
    ok: !!pk,
    t: pk
      ? "Parcel number recorded"
      : String(docCase(d).parcel || "").trim()
        ? "The parcel number is not 12 digits — correct it in Accela, then import this inspection again"
        : "No parcel number on the case — a notice cannot be issued without one. Add it in Accela, then import this inspection again",
  };
}

export function inspectionDateReadiness({ at, services }) {
  return {
    ok: validISO(at.date) && at.date <= recordDay(services.today),
    t:
      validISO(at.date) && at.date <= recordDay(services.today)
        ? "Inspection date recorded"
        : "No inspection date — enter the date of the reinspection this document is written from",
    targets: [checkTarget(at.own ? '[data-doc="inspDate"]' : '[data-case="date"]', "Inspection date")],
  };
}

export function inspectionTimeReadiness({ at }) {
  return {
    ok: !!parseTime(at.time),
    t: parseTime(at.time) ? "Inspection time recorded" : "Enter the inspection time before generating this document",
    targets: [checkTarget('[data-doc="inspTime"]', "Inspection time")],
  };
}

export function inspectionReadiness(context) {
  const { d } = context;
  const at = inspAt(d);
  const inspectionContext = { ...context, at };
  const rows = readinessRows(inspectionReadinessRules, inspectionContext);
  if (d.type === "notice") rows.push(noticeParcelReadiness(context));
  rows.push(inspectionDateReadiness(inspectionContext));
  if (at.own) rows.push(inspectionTimeReadiness(inspectionContext));
  return rows;
}
