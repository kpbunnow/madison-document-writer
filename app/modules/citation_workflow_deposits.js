// Citation deposit rules: schedule matching, retained fields, deposit faults and completion, and deposit requests.
import { itemLibraryKey } from "./document_rules.js";
import {
  resolveCitationAmount,
  cents,
  courtCents,
  canonicalOrdinance,
  resolveOrdinance,
  CITATION_POLICY,
  policyAt,
  tierOrdinal,
  tierLabel,
  defendantKey,
} from "./citation_policy.js";
import { money, validMoney, checkTarget, citSelector, checkAttr } from "./presentation_format.js";
import { validISO } from "./calendar.js";
import { stableJSON, ownValue } from "./record_values.js";
import { CITFEES } from "./document_types.js";
import { docCase } from "./writer_queries.js";

export const retainedDepositFields = [
  "amount",
  "base",
  "cc",
  "depositMode",
  "tier",
  "scheduleEntryId",
  "assessments",
  "pricedOn",
  "policyVersionHash",
  "depositSource",
  "measurements",
  "mandatoryAppearance",
  "overrideBasis",
];

export function depositAmountContext({ c, i }, tier = c.tier || 1) {
  return {
    ordinance: c.ord,
    libraryItem: i ? itemLibraryKey(i) : "",
    entryId: c.scheduleEntryId,
    tier,
    date: c.pricedOn || c.issued,
    measurements: c.measurements || {},
  };
}

export function matchingSchedule(ctx) {
  const { c, f, ordinal, pick } = ctx;
  if (f?.rule) {
    const result = resolveCitationAmount(depositAmountContext(ctx, ordinal));
    if (result.kind !== "priced" || money(result.base) !== money(c.base)) return false;
  } else if (!pick || money(pick.a) !== money(c.base)) return false;
  return cents(c.cc) === courtCents(c.pricedOn || c.issued);
}

// Rules are ordered refusal precedence. A terminal success deliberately skips later rules.
export const depositRules = [
  { id: "ordinance", ok: ({ c }) => !!canonicalOrdinance(c.ord), message: () => "Choose one complete citation ordinance." },
  { id: "issue-date", ok: ({ c }) => !c.issued || validISO(c.issued), message: () => "Enter a valid citation issue date." },
  { id: "pricing-date-shape", ok: ({ c }) => !c.pricedOn || validISO(c.pricedOn), message: () => "Enter a valid pricing date." },
  { id: "edited-deposit", ok: ({ c }) => !c.depositEditInvalid, message: () => "Correct the deposit field before confirming." },
  { id: "reconfirmation", ok: ({ c }) => !c.reconfirmDeposit, message: () => "Re-confirm deposit after the charge or basis changed." },
  {
    id: "stale-weeds",
    ok: ({ c }) => !(canonicalOrdinance(c.ord) === "27.05(2)(s)" && /noxious\s+weeds/i.test(c.desc || "")),
    message: () => "27.05(2)(s) is Removal of Debris; it cannot print the stale weeds description.",
  },
  {
    id: "method",
    ok: (ctx) => {
      ctx.mode = ctx.c.depositMode || "schedule";
      return ["schedule", "base", "total"].includes(ctx.mode);
    },
    message: () => "Choose a deposit method.",
  },
  {
    id: "manual-source",
    ok: ({ c, mode }) => mode === "schedule" || String(c.depositSource || "").trim().length >= 10,
    message: () => "Record the approved schedule, court instruction or other authority (at least 10 characters).",
  },
  {
    id: "mandatory",
    applies: ({ c, d }) => c.mandatoryAppearance && d?.authoringVersion >= 8,
    terminal: true,
    ok: ({ c, i }) => {
      const f = resolveOrdinance(c.ord, i ? itemLibraryKey(i) : "", c.scheduleEntryId, c.pricedOn || c.issued);
      return f?.rule?.kind === "mandatory" && !c.amount;
    },
    message: () => "Mandatory appearance permits no deposit.",
  },
  {
    id: "positive-amount",
    ok: ({ c }) => validMoney(c.amount) && +c.amount > 0,
    message: () => "Enter a positive cash deposit with at most two decimal places.",
  },
  {
    id: "retained-correction",
    applies: (ctx) => {
      const { c, d, i, services } = ctx;
      ctx.original = d && i && services.citationPricing.unchangedCorrection(d, i, c);
      return !!ctx.original;
    },
    terminal: true,
    ok: ({ c, original }) => retainedDepositFields.every((key) => stableJSON(original[key]) === stableJSON(c[key])),
    message: () => "An unchanged charge retains its original deposit and pricing basis.",
  },
  {
    id: "override",
    applies: ({ c, d }) => d?.authoringVersion >= 9 && c.overrideBasis,
    ok: (ctx) => {
      const { services } = ctx;
      ctx.overrideFault = services.administration.overrideFault(ctx.c, ctx.d);
      return !ctx.overrideFault;
    },
    message: (ctx) => ctx.overrideFault,
  },
  {
    id: "calculated-method",
    applies: ({ c, d, mode }) => d?.authoringVersion >= 8 && mode !== "schedule" && !c.overrideBasis,
    ok: (ctx) => resolveCitationAmount(depositAmountContext(ctx)).kind !== "priced",
    message: () => "This charge has a calculated deposit. Use Scheduled deposit.",
  },
  {
    id: "required-pricing-date",
    applies: ({ d }) => d?.authoringVersion >= 7,
    ok: ({ c }) => validISO(c.pricedOn),
    message: () => "Enter a valid pricing date.",
  },
  { id: "effective-pricing-date", ok: ({ c }) => validISO(c.pricedOn || c.issued), message: () => "Enter a valid pricing date." },
  {
    id: "zero-base",
    ok: ({ c, d, mode }) => !(d?.authoringVersion >= 8 && mode !== "total" && cents(c.base) === 0 && !CITATION_POLICY.allowZeroBaseDeposits),
    message: () => "A zero forfeiture needs City Attorney approval",
  },
  {
    id: "approved-total",
    applies: ({ mode }) => mode === "total",
    terminal: true,
    ok: ({ c }) => !c.assessments,
    message: () => "An approved total must not retain a calculated assessment breakdown. Choose the deposit method again.",
  },
  {
    id: "base-and-costs",
    ok: ({ c }) =>
      validMoney(c.base) && validMoney(c.cc) && +c.cc >= CITFEES.ccMin && +c.cc <= policyAt(c.pricedOn || c.issued).fees.ccMaxCents / 100,
    message: () => "Enter a valid base deposit and court costs between $15 and $48.",
  },
  {
    id: "assessment-total",
    ok: ({ c, services }) => money(services.feeLines(c.base, c.cc, c.pricedOn || c.issued).total) === money(c.amount),
    message: () => "The deposit does not match its recorded base and assessments.",
  },
  {
    id: "tier-integer",
    applies: ({ mode }) => mode === "schedule",
    ok: ({ c }) => !(c.tierOverrideSource && String(c.tierOverrideSource).trim().length >= 10 && !/^[1-9]\d*$/.test(String(c.tierOverride || ""))),
    message: () => "An approved offense tier must be a positive whole number.",
  },
  {
    id: "tier-source",
    applies: ({ mode }) => mode === "schedule",
    ok: ({ c }) =>
      !((c.tierOverride && !String(c.tierOverrideSource || "").trim()) || (c.tierOverrideSource && String(c.tierOverrideSource).trim().length < 10)),
    message: () => "An approved tier override requires its recorded source (at least 10 characters).",
  },
  {
    id: "respondent",
    applies: ({ mode }) => mode === "schedule",
    ok: (ctx) => {
      const { c, d, i } = ctx;
      ctx.f = resolveOrdinance(c.ord, i ? itemLibraryKey(i) : "", c.scheduleEntryId, c.pricedOn || c.issued);
      ctx.ordinal = tierOrdinal(c.tier);
      ctx.pick = ctx.f?.tiers?.[Math.min(ctx.ordinal, ctx.f.tiers.length) - 1];
      return scheduleRespondent(d, ctx.f);
    },
    message: () => "Scheduled pricing needs the respondent name and mailing address, or an approved manual basis.",
  },
  {
    id: "scheduled-match",
    applies: ({ mode }) => mode === "schedule",
    ok: matchingSchedule,
    message: () => "No matching scheduled deposit. Correct the ordinance or enter an approved deposit and source.",
  },
  {
    id: "computed-tier",
    applies: ({ mode }) => mode === "schedule",
    ok: ({ c, ordinal }) => !(c.computedTier && ordinal !== c.computedTier && !c.tierOverrideSource),
    message: ({ c }) => "Expected tier " + tierLabel(c.computedTier) + ". Review the counted citations.",
  },
];

export function scheduleRespondent(d, f) {
  return !(d && f && f.window !== "site" && f.window?.kind !== "site-season" && !defendantKey(docCase(d)));
}

export function depositRuleFault(context) {
  for (const rule of depositRules) {
    if (rule.applies && !rule.applies(context)) continue;
    if (!rule.ok(context)) return rule.message(context);
    if (rule.terminal) return "";
  }
  return "";
}

export const scheduledOffenseNeeded = (c) =>
  !c.scheduleEntryId && CITATION_POLICY.entries.filter((e) => e.ordinance === canonicalOrdinance(c.ord)).length > 1;

/* Authoring checks. Each phase receives the owner's services explicitly, so every service read stays at its original point. */
export function checkCollector(out) {
  let targetItem = null;
  const check = (ok, t, fields = []) =>
    out.push({
      ok,
      t,
      ...(targetItem && fields.length
        ? { targets: fields.map((f) => checkTarget(citSelector(targetItem.id, f), "Item " + targetItem.no + " · " + f)) }
        : {}),
    });
  return { check, target: (item) => (targetItem = item) };
}

export function depositFault(services, c, d = null, i = null) {
  return depositRuleFault({ c, d, i, services });
}

export function isDepositComplete(services, d) {
  return (
    !Object.keys(d.depositRequests || {}).length &&
    (d.items || []).filter((i) => i.cite && !i.withdrawn).every((i) => !depositFault(services, ownValue(d.cits, i.id) || {}, d, i))
  );
}

export function depositRequestMessage(services, i, request) {
  if (services.choosesCharge(i) && !String(request.ord || "").trim()) return "choose the charged ordinance from its sections.";
  if (scheduledOffenseNeeded(request)) return "choose the scheduled offense in Citation review.";
  if (!canonicalOrdinance(request.ord)) return "choose one complete ordinance and complete the approved deposit basis in Citation review.";
  return request.measurementFields?.length
    ? "complete the required measurements in Citation review."
    : "complete the approved deposit basis in Citation review.";
}

export function depositRequestSelector(i, request) {
  return (
    '[data-deposit-form="' +
    checkAttr(i.id) +
    '"] ' +
    (request.measurementFields?.length
      ? '[name^="measure-"]'
      : canonicalOrdinance(request.ord) && scheduledOffenseNeeded(request)
        ? '[name="scheduleEntryId"]'
        : '[name="ord"]')
  );
}

export function depositRequestEntry(services, i, request, prefix) {
  const t = prefix + depositRequestMessage(services, i, request);
  return { ok: false, t, targets: [checkTarget(depositRequestSelector(i, request), "Item " + i.no + " · complete charge")] };
}
