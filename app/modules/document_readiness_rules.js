// Readiness rows: each readiness message and the base rule table, with the context the rules read.
import { specialType, isHistoryDoc } from "./document_rules.js";
import { citationOnlyItem, citationOnlyFollowup } from "./citation_disposition.js";
import { validISO, daysBetween } from "./calendar.js";
import { recordDay } from "../assets/shared.js";
import { docCase } from "./writer_queries.js";
import { countBlanks, fmtDate, checkTarget, itemSelector } from "./presentation_format.js";
import { defendantLines } from "./defendant_contact.js";
import { isLLC } from "./mailing_rules.js";

export function readinessComp({ d }) {
  return d.type === "compliance";
}

export function readinessSpecial({ d }) {
  return !!specialType(d.type);
}

export function readinessNoDates({ comp, special, d, services }) {
  return comp || special || isHistoryDoc(d) || services.snow.is(d);
}

export function readinessLive({ comp, d }) {
  return comp
    ? d.items.filter((i) => !i.withdrawn && !citationOnlyItem(i))
    : d.items.filter((i) => !i.done && !i.withdrawn && !(citationOnlyFollowup(d) && citationOnlyItem(i)));
}

export function readinessNoComply({ comp, d, services }) {
  return comp
    ? d.items
        .filter((i) => !i.withdrawn && !citationOnlyItem(i))
        .filter((i) => !validISO(i.doneOn) || i.doneOn > recordDay(services.today) || i.doneOn < (docCase(d).date || "")).length
    : 0;
}

export function readinessNotAllDone({ comp, d }) {
  return comp ? d.items.filter((i) => !i.done && !i.withdrawn && !citationOnlyItem(i)).length : 0;
}

export function readinessBlanks({ live }) {
  return live.reduce((n, i) => n + countBlanks(i.text), 0);
}

export function readinessNoDue({ noDates, live }) {
  return noDates ? 0 : live.filter((i) => !i.due && !citationOnlyItem(i)).length;
}

/* A Reinspection Notice reports the reinspection and prints every due date already assigned, including ones that have
   passed; it never assigns a deadline, so the checks that police a newly assigned date do not apply to it. */
export function readinessKeepsDates({ d }) {
  return d.type === "reinspectionNotice";
}

/* Also collects, from the same reads, the items due after today but on or before a mailing date later than today: the
   helper refuses an outstanding due date that is not after the mailing date (publication_validation.py). */
export function readinessPast(context) {
  const { noDates, keepsDates, live, services, d } = context;
  context.beforeMailing = [];
  return noDates || keepsDates
    ? 0
    : live.filter((i) => {
        if (!(i.due && validISO(i.due) && !services.unchangedCorrectionValue(d, i.id, "due"))) return false;
        const day = recordDay(services.today);
        if (!d.correction && validISO(d.mailed) && d.mailed > day && i.due > day && i.due <= d.mailed) context.beforeMailing.push(i);
        return daysBetween(day, i.due) < 1;
      }).length;
}

// Only when it applies, so a document mailed today keeps exactly its earlier checks.
export function beforeMailingRows({ beforeMailing, d }) {
  const n = beforeMailing.length;
  return n
    ? [
        {
          ok: false,
          t:
            n +
            " due date" +
            (n === 1 ? " is" : "s are") +
            " on or before the mailing date (" +
            fmtDate(d.mailed) +
            "); a due date must come after the date the document is mailed",
          targets: itemTargets(beforeMailing, "due"),
        },
      ]
    : [];
}

export function readinessBadDue({ noDates, live }) {
  return noDates ? 0 : live.filter((i) => i.due && !validISO(i.due)).length;
}

export function readinessNoSec({ live }) {
  return live.filter((i) => !i.sections.length).length;
}

export function readinessOwn({ d }) {
  return defendantLines(docCase(d), !!d.draft);
}

export function readinessAddrOk({ own }) {
  return own.length >= 3 && /\b[A-Z]{2}\.?\s+\d{5}(-\d{4})?$/.test(own[own.length - 1] || "");
}

export function readinessCited({ d }) {
  return d.items.filter((i) => i.cite && !i.withdrawn);
}

export function readinessCitMissing({ d, cited }) {
  return d.type !== "citation"
    ? 0
    : cited.reduce(
        (n, i) =>
          n +
          ["num", "courtDate", "amount", "desc", "ord"].filter(
            (f) => !(f === "amount" && d.cits?.[i.id]?.mandatoryAppearance) && !String(((d.cits || {})[i.id] || {})[f] || "").trim(),
          ).length,
        0,
      );
}

export function readinessCitBad({ d, cited, services }) {
  return d.type !== "citation"
    ? 0
    : cited.filter((i) => {
        const cd = ((d.cits || {})[i.id] || {}).courtDate;
        return !cd || !validISO(cd) || (!services.unchangedCourtDate(d, i.id) && daysBetween(recordDay(services.today), cd) < 1);
      }).length;
}

export function readinessNoAgent({ d, services }) {
  return d.type === "citation" && isLLC(docCase(d))
    ? services.addressProblem(...["name", "addr", "city"].map((key) => (docCase(d).agent || {})[key]))
    : "";
}

export function readinessNoBadge({ d, cited }) {
  return d.type !== "citation" ? 0 : cited.filter((i) => !String(((d.cits || {})[i.id] || {}).deptId || "").trim()).length;
}

export function readinessNoBase({ d, cited, services }) {
  return d.type !== "citation"
    ? 0
    : cited.filter((i) => {
        const cc = (d.cits || {})[i.id] || {};
        return services.citationDepositFault(cc, d, i) !== "";
      }).length;
}

export function readinessTight({ noDates, keepsDates, live, services }) {
  return noDates || keepsDates
    ? 0
    : live.filter((i) => i.due && daysBetween(recordDay(services.today), i.due) > 0 && daysBetween(recordDay(services.today), i.due) < 7).length;
}

export function readinessFar({ noDates, keepsDates, live, services, d }) {
  return noDates || keepsDates
    ? 0
    : live.filter((i) => i.due && !services.unchangedCorrectionValue(d, i.id, "due") && daysBetween(recordDay(services.today), i.due) > 180).length;
}

export function readinessDraft({ live, services }) {
  return live.filter(services.catalogDraftBlocked).length;
}

export function readinessContext(d, services) {
  const context = { d, services };
  context.comp = readinessComp(context);
  context.special = readinessSpecial(context);
  context.noDates = readinessNoDates(context);
  context.keepsDates = readinessKeepsDates(context);
  context.live = readinessLive(context);
  context.noComply = readinessNoComply(context);
  context.notAllDone = readinessNotAllDone(context);
  context.blanks = readinessBlanks(context);
  context.noDue = readinessNoDue(context);
  context.past = readinessPast(context);
  context.badDue = readinessBadDue(context);
  context.noSec = readinessNoSec(context);
  context.own = readinessOwn(context);
  context.addrOk = readinessAddrOk(context);
  context.cited = readinessCited(context);
  context.citMissing = readinessCitMissing(context);
  context.citBad = readinessCitBad(context);
  context.noAgent = readinessNoAgent(context);
  context.noBadge = readinessNoBadge(context);
  context.noBase = readinessNoBase(context);
  context.tight = readinessTight(context);
  context.far = readinessFar(context);
  context.draft = readinessDraft(context);
  return context;
}

export function readinessRows(rules, context) {
  return rules.map((rule) => ({ ok: rule.ok(context), ...(rule.soft === undefined ? {} : { soft: rule.soft }), t: rule.message(context) }));
}

export const baseReadinessRules = [
  {
    id: "mailing-format",
    ok: ({ addrOk }) => addrOk,
    message: ({ own, addrOk }) =>
      !own[0]
        ? "No defendant name on the mailing block"
        : own.length < 3
          ? "Mailing block needs a name, a street line and a city, state and ZIP"
          : addrOk
            ? "Mailing block has the required address format"
            : "Last line of the mailing block does not end in a state and ZIP",
  },
  {
    id: "mailing-length",
    ok: ({ own }) => own.length <= 5,
    message: ({ own }) =>
      own.length > 5 ? own.length + " lines in the mailing block — the envelope window fits five" : "Mailing block fits the envelope window",
  },
  {
    id: "items",
    ok: ({ live, d }) => live.length > 0 || !!(d.correction && d.items.length && d.items.every((i) => i.withdrawn)),
    message: ({ comp, live, d }) =>
      comp
        ? live.length
          ? live.length + " item" + (live.length === 1 ? "" : "s") + " on the letter"
          : "No items on the letter"
        : live.length
          ? live.length +
            " item" +
            (live.length === 1 ? "" : "s") +
            " outstanding" +
            (d.items.length > live.length ? ", " + (d.items.length - live.length) + " shown as corrected" : "")
          : d.items.length
            ? "Every item is already corrected — nothing for this document to order"
            : "No violation items yet — add at least one",
  },
  {
    id: "blanks",
    ok: ({ blanks }) => blanks === 0,
    message: ({ blanks }) =>
      blanks ? blanks + " unfilled bubble" + (blanks === 1 ? "" : "s") + " in the corrective action text" : "No unfilled blanks",
  },
  {
    id: "missing-due",
    ok: ({ noDue }) => noDue === 0,
    message: ({ services, d, noDue }) =>
      services.snow.is(d)
        ? "Snow item is exempt from due dates"
        : noDue
          ? noDue + " item" + (noDue === 1 ? " has" : "s have") + " no due date"
          : d.items.some(citationOnlyItem)
            ? "Citation-only items need no repair deadline; other violations keep their deadlines"
            : "Every item has a due date",
  },
  {
    id: "past-due",
    ok: ({ past }) => past === 0,
    message: ({ past, keepsDates }) =>
      past
        ? past + " due date" + (past === 1 ? " is" : "s are") + " today or in the past"
        : keepsDates
          ? "Due dates are kept as already assigned"
          : "Due dates are in the future",
  },
  {
    id: "invalid-due",
    ok: ({ badDue }) => badDue === 0,
    message: ({ badDue }) =>
      badDue ? badDue + " due date" + (badDue === 1 ? " is not" : "s are not") + " a real calendar date" : "Every due date reads as a calendar date",
  },
  {
    id: "sections",
    ok: ({ noSec }) => noSec === 0,
    message: ({ noSec }) => (noSec ? noSec + " item" + (noSec === 1 ? " has" : "s have") + " no ordinance section" : "Every item cites an ordinance"),
  },
  {
    id: "catalog-review",
    ok: ({ draft }) => draft === 0,
    message: ({ draft }) =>
      draft
        ? draft +
          (draft === 1 ? " item uses" : " items use") +
          " draft language or retired catalog language; division review is required. Open Order language or choose a reviewed item. Editing text alone cannot approve it."
        : "No unreviewed or retired catalog language",
  },
  {
    id: "far-due",
    ok: ({ far }) => far === 0,
    message: ({ far, keepsDates }) =>
      far
        ? far + " due date" + (far === 1 ? " is" : "s are") + " more than six months out"
        : keepsDates
          ? "Due dates are kept as already assigned"
          : "Due dates fall in a normal range",
  },
  {
    id: "short-due",
    ok: ({ tight }) => tight === 0,
    soft: true,
    message: ({ tight }) =>
      tight
        ? tight + " due date" + (tight === 1 ? " is" : "s are") + " less than a week out — confirm that is intended"
        : "No unusually short compliance windows",
  },
];

export const itemTargets = (items, field) => items.map((i) => checkTarget(itemSelector(i.id, field), "Item " + i.no));
