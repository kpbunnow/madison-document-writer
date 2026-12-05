// @ts-check
/** @typedef {typeof P} Policy */
/** @typedef {{kind:string,[key:string]:unknown}} ScheduleRule */
/** @typedef {{key:string,boolean?:boolean,min?:number,max?:number,whole?:boolean,[key:string]:unknown}} MeasurementField */
/** A schedule row as this module reads it: policy entries and fallbacks, dated versions and the manual-only placeholder.
 * @typedef {{id?:string,ordinance?:string,description?:string,rawText?:string,status?:string,stale?:boolean,notice?:string,
 * sizeBand?:string,rule?:ScheduleRule|null,measurements?:MeasurementField[]|null,tiers:{amountCents:number,ordinal:number}[],
 * [key:string]:unknown}} ScheduleRow */
/** A resolved charge: the schedule row's facts with its printed tiers and how it was reached.
 * @typedef {{id?:string,ordinance?:string,description?:string,rawText?:string,status?:string,stale?:boolean,notice?:string,sizeBand?:string,
 * rule?:ScheduleRule|null,measurements?:MeasurementField[]|null,o:string,desc:string,raw?:string,tiers:{a:number,l:string,ordinal:number}[],
 * resolvedVia:string,exact?:boolean,why:string,[key:string]:unknown}} ResolvedCharge */
/** The facts a rule base reads, shared by schedule rows and resolved charges. @typedef {{rule?:ScheduleRule|null,measurements?:MeasurementField[]|null}} RuleFacts */
/** @typedef {import("./contracts.js").ParsedOwnerAddress} ParsedOwnerAddress */
/** @template T @typedef {T & {from?:string|null,to?:string|null}} Dated */
/** A policy as pricing reads it, undated or with its dated parameters and rows chosen.
 * @typedef {{entries:(ScheduleRow & {ordinance:string})[],fallback:FallbackRow[],excludedPhantoms:string[],itemMappings:Record<string, ChargeMapping[]|undefined>,
 * chargeMappings:Record<string, ChargeMapping|undefined>,versionHash?:string,fees:{penaltyPercent:number,jailMinimumCents:number,jailPercent:number,
 * crimeLabCents:number,courtRates:{cents:number,[key:string]:unknown}[],[key:string]:unknown},[key:string]:unknown}} DatedPolicy */
/** @typedef {{id:string,ch:string[],sec:string[],tiers:{amountCents:number,ordinal:number}[],[key:string]:unknown}} FallbackRow */
/** @typedef {{area?:number,days?:number,diameter?:number,removed?:boolean,[key:string]:number|boolean|undefined}} Measurements */
/** A charge mapping as this module reads it. @typedef {{chargedOrdinance?:string,scheduleOrdinance?:string|null,status?:string,source?:string,printedDescription?:string}} ChargeMapping */
/** A respondent or property as pricing reads it.
 * @typedef {{parcel?:unknown,address?:unknown,ownerAddr?:unknown[],ownerAddressParsed?:ParsedOwnerAddress|null,[key:string]:unknown}} PricingParty */
/* Browser interpretation of the exact generated policy also read by Python. */
import { normParcel as normalizedParcel } from "../assets/shared.js";
import { CITATION_POLICY as P } from "./data/citation_policy.js";
import { violatorActive, violatorOf } from "./mailing_rules.js";
import {
  isBandsRule,
  isBuildingDurationRule,
  isPerInchRule,
  isTiersRule,
  isTreeAlternativeRule,
  isTreeIncrementRule,
  measured,
} from "./policy_schedule.js";
export const CITATION_POLICY = P;
/** @type {Record<string, string|undefined>} */
const STREET_WORDS = P.streetWords;
// The same explicit whitespace set as helper/citation_pricing.py: JavaScript's and Python's \s differ (U+0085, U+FEFF and
// the separators U+001C to U+001F), so neither runtime's class is used for ordinance text.
const WHITESPACE = /[\t\n\v\f\r \x1c-\x1f\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/g;
/** @param {unknown} value @returns {string} */
export function canonicalOrdinance(value) {
  let t = String(value || "")
    .replace(WHITESPACE, "")
    .replace(new RegExp(P.prefix, "i"), "")
    .replace(/^sps/i, "SPS")
    .replace(/\(([^)]+)\)/g, (_, x) => "(" + x.toLowerCase() + ")");
  if (/\)\d+$/.test(t)) t += ".";
  return new RegExp(P.grammar).test(t) ? t : "";
}
/** @param {number} n */
export const tierLabel = (n) => n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th");
/** @param {unknown} t */
export const tierOrdinal = (t) => Math.max(1, parseInt(String(t), 10) || 1);
/** @param {unknown} value @returns {number|null} */
export function cents(value) {
  const t = String(value);
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(t)) return null;
  const [whole, fraction = ""] = t.split("."),
    n = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(n) ? n : null;
}
/** @param {string} issued @returns {number} */
export function courtCents(issued) {
  const rates = policyAt(issued).fees.courtRates;
  return rates[rates.length - 1].cents;
}
/** @param {number} base @param {number} court @param {string} [date] */
export function assessmentCents(base, court, date) {
  const f = (date ? policyAt(date) : P).fees,
    penalty = Math.floor((base * f.penaltyPercent + 50) / 100),
    jail = Math.max(f.jailMinimumCents, Math.floor((base * f.jailPercent + 50) / 100));
  return { base, penalty, jail, crimeLab: f.crimeLabCents, court, total: base + penalty + jail + f.crimeLabCents + court };
}
/** @param {ScheduleRow} e @param {string} via @param {string} charge @param {string} [description] @returns {ResolvedCharge} */
function compatible(e, via, charge, description) {
  const ready = (!!e.rule && e.rule.kind !== "not-determined") || (e.status === "verified" && !e.stale);
  return {
    ...e,
    o: e.ordinance || charge,
    desc: description || e.description || "",
    raw: e.rawText,
    tiers: ready ? e.tiers.map((t) => ({ a: t.amountCents / 100, l: tierLabel(t.ordinal), ordinal: t.ordinal })) : [],
    resolvedVia: via,
    exact: via === "exact",
    why: ready
      ? (e.notice ? e.notice + " " : "") + "Priced under " + (e.ordinance || "MGO 1.08(3)(b)") + ", " + (e.description || e.rawText)
      : "Manual deposit required: " + (e.stale ? "the scheduled charge is stale." : "this row has no division verification."),
  };
}
/** @param {ScheduleRow[]} exact @param {string} entryId @param {string} charge @param {ChargeMapping|undefined} mapping @returns {ResolvedCharge} */
function exactOrdinanceSelection(exact, entryId, charge, mapping) {
  const chosen = entryId
    ? exact.find((e) => e.id === entryId)
    : exact.length === 1 || exact.every((e) => e.rule && JSON.stringify(e.rule) === JSON.stringify(exact[0].rule))
      ? exact[0]
      : null;
  return chosen
    ? compatible(chosen, "exact", charge, mapping?.printedDescription)
    : {
        o: charge,
        id: "ambiguous-" + charge,
        desc: "",
        tiers: [],
        raw: "",
        resolvedVia: "none",
        why: "Choose the scheduled offense; this ordinance has multiple rows.",
      };
}

/** @param {DatedPolicy} P @param {string} charge @param {ChargeMapping|undefined} mapping @returns {ResolvedCharge|null} */
function fallbackOrdinanceSelection(P, charge, mapping) {
  // An enumerated ancestor never authorizes a subdivision by itself.
  if (P.entries.some((e) => charge.startsWith(e.ordinance) && /^[\(\d]/.test(charge.slice(e.ordinance.length)))) return null;
  const children = P.entries.filter((e) => e.ordinance.startsWith(charge + "("));
  if (children.length === 1) return compatible(children[0], "child:" + children[0].ordinance, charge, mapping?.printedDescription);
  // A canonical, non-SPS charge always starts with its chapter and section.
  const section = /^(\d+)\.(\d+)/.exec(charge);
  if (!section) return null;
  const fb = P.fallback.find((e) => e.ch.includes(section[1]) || e.sec.includes(section[0]));
  return fb ? compatible({ ...fb, id: fb.id + ":" + charge }, "ladder", charge, mapping?.printedDescription) : null;
}

/** @param {DatedPolicy} P @param {string} charge */
const unpriceable = (P, charge) => !charge || P.excludedPhantoms.includes(charge) || charge.startsWith("SPS");

/** @param {DatedPolicy} P @param {string} libraryKey @param {string} charge */
const chargeMapping = (P, libraryKey, charge) => P.itemMappings[libraryKey]?.find((m) => m.chargedOrdinance === charge) || P.chargeMappings[charge];

/** Manual-only mappings yield to an exact schedule row from 2026-10-11.
 * @param {ChargeMapping} mapping @param {string|undefined} date @param {unknown[]} exact */
const manualOnly = (mapping, date, exact) => mapping?.status === "manual-only" && !(!!date && date >= "2026-10-11" && exact.length);

/** The single schedule row a verified or calculated mapping names, or null.
 * @param {DatedPolicy} P @param {ChargeMapping|undefined} mapping @param {string} charge @returns {ResolvedCharge|null} */
function mappedSelection(P, mapping, charge) {
  if (!(mapping && ["verified", "calculated"].includes(mapping.status ?? ""))) return null;
  const exact = P.entries.filter((e) => e.ordinance === mapping.scheduleOrdinance);
  return exact.length === 1 ? compatible(exact[0], "mapped:" + mapping.scheduleOrdinance, charge, mapping.printedDescription) : null;
}

/** @param {unknown} value @param {string} [libraryKey] @param {string} [entryId] @param {string} [date] @returns {ResolvedCharge|null} */
export function resolveOrdinance(value, libraryKey = "", entryId = "", date) {
  /** @type {DatedPolicy} */
  const P = date ? policyAt(date) : CITATION_POLICY;
  const charge = canonicalOrdinance(value);
  if (unpriceable(P, charge)) return null;
  const exact = P.entries.filter((e) => e.ordinance === charge);
  const mapping = chargeMapping(P, libraryKey, charge);
  if (mapping && manualOnly(mapping, date, exact))
    return {
      ...compatible({ tiers: [], status: "manual-only", rawText: mapping.source }, "none", charge, mapping.printedDescription),
      id: "manual-" + charge,
    };
  if (exact.length) return exactOrdinanceSelection(exact, entryId, charge, mapping);
  return mappedSelection(P, mapping, charge) || fallbackOrdinanceSelection(P, charge, mapping);
}
/** @param {PricingParty} k @returns {string} */
export function respondentKey(k) {
  const p = k.ownerAddressParsed;
  if (p?.accepted && JSON.stringify(p.acceptedLines) === JSON.stringify(k.ownerAddr)) return p.ownerKey || "";
  const lines = (k.ownerAddr || []).map((x) => String(x || "").trim()).filter(Boolean),
    zip = /(\d{5})(?:-\d{4})?\s*$/.exec(lines.at(-1) || "");
  const street = lines
    .slice(0, -1)
    .reverse()
    .find((x) => /^(\d|P\.?\s*O\.?\s*BOX\b|POBOX\b)/i.test(x));
  if (!zip || !street) return "";
  const normalized = street
    .toUpperCase()
    .replace(/\bP\.?\s*O\.?\s*BOX\b/g, "PO BOX")
    .replace(/\bPOBOX\b/g, "PO BOX")
    .replace(/#\s*/g, " UNIT ")
    .replace(/[^A-Z0-9 \/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => STREET_WORDS[w] || w)
    .join(" ")
    .replace(/\bUNIT UNIT\b/g, "UNIT");
  return normalized + "|" + zip[1];
}
/* The respondent for citation pricing: the Violator's mailing address when one is set, otherwise the owner's. The case
   summary and Reports keep using respondentKey (the property owner). Mirrored by citation_pricing.py defendant_key. */
/** @param {import("./contracts.js").MailingCase & PricingParty} k @returns {string} */
export function defendantKey(k) {
  if (!violatorActive(k)) return respondentKey(k);
  const v = violatorOf(k);
  if (!v) return respondentKey(k); // violatorActive already found a Violator
  return respondentKey({ ownerAddr: [v.addr, v.city], ownerAddressParsed: v.addressParsed });
}
/* R34: property matching for site and site-season windows; mirrored exactly by citation_pricing.py. */
/** @param {unknown} address @returns {string} */
function propertyKey(address) {
  const t = String(address || "")
    .split(",")[0]
    .toUpperCase()
    .replace(/#\s*/g, " UNIT ")
    .replace(/[^A-Z0-9 \/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/^\d/.test(t)) return "";
  return t
    .split(" ")
    .map((w) => STREET_WORDS[w] || w)
    .join(" ")
    .replace(/\bUNIT UNIT\b/g, "UNIT");
}
/** @param {PricingParty|null|undefined} a @param {PricingParty|null|undefined} b */
export function sameSite(a, b) {
  const pa = normalizedParcel(a?.parcel),
    pb = normalizedParcel(b?.parcel);
  if (pa && pb) return pa === pb;
  const ka = propertyKey(a?.address),
    kb = propertyKey(b?.address);
  if (ka || kb) return !!ka && ka === kb;
  const ra = String(a?.address || "")
    .trim()
    .toUpperCase();
  return (
    !!ra &&
    ra ===
      String(b?.address || "")
        .trim()
        .toUpperCase()
  );
}
/** @param {PricingParty|null|undefined} k */
export const siteBasis = (k) => (normalizedParcel(k?.parcel) ? "parcel" : propertyKey(k?.address) ? "address" : "unavailable");
// A real calendar date in YYYY-MM-DD form, as the helper's date.fromisoformat requires.
/** @param {unknown} value @returns {value is string} */
const calendarDay = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
};
/** @param {unknown} date @param {unknown} violationDate @param {string|{kind?:string,startMonthDay?:string,months?:number,years?:number}} window */
export function withinWindow(date, violationDate, window) {
  if (!calendarDay(date) || !calendarDay(violationDate) || date > violationDate) return false;
  if (typeof window === "string") return true;
  if (window.kind === "site-season") {
    const start = window.startMonthDay || "07-01",
      year = Number(violationDate.slice(0, 4)) - (violationDate.slice(5) < start ? 1 : 0);
    return date >= year + "-" + start;
  }
  const [y, m, d] = violationDate.split("-").map(Number),
    months = window.months || 12 * measured(window.years);
  const target = new Date(Date.UTC(y, m - 1 - months, 1)),
    last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const cutoff = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
  return date >= cutoff;
}

// Division choice pending City Attorney: issue date selects the law in force.
export const pricingDateBasis = P.pricingDateBasis || "issue";
/** @param {{violDate?:string,issued?:string}} c @param {{inspDate?:string,mailed?:string,frozen?:{case?:{date?:string}}}|null|undefined} d @param {string} [inspectionDate] */
export const citationPricingDate = (c, d, inspectionDate = "") =>
  pricingDateBasis === "violation" ? c.violDate || d?.inspDate || d?.frozen?.case?.date || inspectionDate : c.issued || d?.mailed;
export const formatDollarsOnLegacyReprints = false;
const depositNumbers = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** @param {unknown} value */
export function formatDeposit(value) {
  const n = cents(value);
  return n !== null && n > 0 ? "$" + depositNumbers.format(n / 100) : "";
}
/** @param {string} o @param {string} libraryItem @param {string} entryId @param {string} date @param {Measurements} measurements @returns {ResolvedCharge|null} */
function amountSchedule(o, libraryItem, entryId, date, measurements) {
  let f = null;
  if (o === "29.40(4)(b)" && Number.isFinite(measurements.area)) {
    const selected = policyAt(date).entries.find(
      (e) => e.ordinance === o && e.sizeBand === (measured(measurements.area) >= 100000 ? "large" : "small"),
    );
    if (selected) f = resolveOrdinance(o, libraryItem, selected.id, date);
  }
  if (!f) f = o ? resolveOrdinance(o, libraryItem, entryId, date) : null;
  return f;
}

/** @param {ResolvedCharge} f @param {unknown} tier @param {string} date */
function mandatoryDeposit(f, tier, date) {
  return {
    kind: "priced",
    mandatoryAppearance: true,
    amount: "",
    base: "",
    cc: "",
    assessments: null,
    tier: tierLabel(tierOrdinal(tier)),
    depositSource: f.raw,
    pricedOn: date,
    policyVersionHash: P.versionHash,
  };
}

/** @param {ResolvedCharge|null} f @param {string} o */
function basisReason(f, o) {
  return (
    f?.why || (!o ? "Choose one complete ordinance." : "No verified fixed deposit for this ordinance. Enter an approved base or total and source.")
  );
}

/** @param {ResolvedCharge|null} f @param {Measurements} measurements */
const measuredBand = (f, measurements) => f && isBandsRule(f.rule) && Number.isFinite(measurements[f.rule.field]);

/** @param {ResolvedCharge|null} f */
const untiered = (f) => !f?.tiers?.length;

/** Why a schedule row cannot price this charge yet, or null.
 * @param {ResolvedCharge|null} f @param {Measurements} measurements @param {string} o @param {unknown} measuredBase */
function scheduleFault(f, measurements, o, measuredBase) {
  // Evaluation order is the original's: each guard reads its facts before testing measuredBase.
  if (measuredBand(f, measurements) && measuredBase === null)
    return { kind: "needs-basis", reason: "The schedule states no amount for this measured value. Record an approved manual basis." };
  if (f?.measurements?.length && measuredBase === null)
    return { kind: "needs-measurement", reason: "Enter the measurement required by the schedule.", fields: f.measurements };
  if (untiered(f) && measuredBase === null) return { kind: "needs-basis", reason: basisReason(f, o) };
  return null;
}

/** @param {ResolvedCharge|null} f @param {unknown} tier @param {Measurements} measurements @param {string} o */
function scheduledMeasurement(f, tier, measurements, o) {
  const measuredBase = f?.rule ? ruleBase(f, tier, measurements) : null;
  return { measuredBase, fault: scheduleFault(f, measurements, o, measuredBase) };
}

/** @param {ResolvedCharge|null} f @param {string} entryId @param {Measurements} measurements */
function amountRowSelection(f, entryId, measurements) {
  return f?.rule?.kind === "building-duration"
    ? {
        scheduleEntryId: f.id,
        rowDescription: f.description,
        ...(entryId && entryId !== f.id
          ? {
              rowSelectionNotice:
                "Floor area of " +
                new Intl.NumberFormat("en-US").format(measured(measurements.area)) +
                " sq ft matches the " +
                (f.sizeBand === "large" ? "100,000 sq ft or more" : "less than 100,000 sq ft") +
                " row",
            }
          : {}),
      }
    : {};
}

/** @param {{ordinance:unknown,libraryItem?:string,tier?:unknown,date:string,entryId?:string,measurements?:Measurements}} request */
export function resolveCitationAmount({ ordinance, libraryItem = "", tier = 1, date, entryId = "", measurements = {} }) {
  const o = canonicalOrdinance(ordinance);
  let f;
  try {
    f = amountSchedule(o, libraryItem, entryId, date, measurements);
  } catch {
    return { kind: "needs-basis", reason: "Enter a valid pricing date." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !Number.isFinite(Date.parse(date + "T00:00:00Z")))
    return { kind: "needs-basis", reason: "Enter a valid issue date." };
  if (f?.rule?.kind === "mandatory") return mandatoryDeposit(f, tier, date);
  const { measuredBase, fault } = scheduledMeasurement(f, tier, measurements, o);
  if (fault) return fault;
  if (!f) return { kind: "needs-basis", reason: "Choose one complete ordinance." }; // scheduledMeasurement already refuses a missing schedule
  const ordinal = tierOrdinal(tier),
    b = measuredBase ?? Math.round(f.tiers[Math.min(ordinal, f.tiers.length) - 1].a * 100),
    cc = courtCents(date),
    v = assessmentCents(b, cc, date);
  const row = amountRowSelection(f, entryId, measurements);
  return {
    ...row,
    kind: "priced",
    mandatoryAppearance: false,
    measurements,
    base: b / 100,
    cc: cc / 100,
    amount: (v.total / 100).toFixed(2),
    assessments: v,
    tier: tierLabel(ordinal),
    resolvedVia: f.resolvedVia,
    pricedEntryId: f.id,
    depositSource: f.raw || f.why,
    pricedOn: date,
    policyVersionHash: P.versionHash,
  };
}

/* The refusal for an incomplete or unreadable pricing date. Writer editing, readiness and review keep an incomplete
   draft editable and show its readiness fault instead (refreshDraftPricing); every other refusal still propagates. */
export const INCOMPLETE_PRICING_DATE = "Enter a valid pricing date.";
/** @template D @param {{refresh:(d:D)=>unknown}} pricing @param {D} d */
export function refreshDraftPricing(pricing, d) {
  try {
    pricing.refresh(d);
  } catch (error) {
    if ((typeof error === "object" && error !== null && "message" in error ? error.message : undefined) !== INCOMPLETE_PRICING_DATE) throw error;
  }
}

const datedPolicyCache = new Map();
/** @param {string} date @returns {DatedPolicy} */
export function policyAt(date) {
  if (datedPolicyCache.has(date)) return datedPolicyCache.get(date);
  // A month or day out of range (2026-13-01) makes an invalid Date; it is refused like any other unreadable date.
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? new Date(date + "T00:00:00Z") : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) throw new Error(INCOMPLETE_PRICING_DATE);
  /** @template {{from?:string|null,to?:string|null}} R @param {R[]} rows @returns {R} */
  const pick = (rows) => {
    const v = rows.find((v) => (!v.from || v.from <= date) && (!v.to || date <= v.to));
    if (!v) throw new Error("No reviewed policy for this date.");
    return v;
  };
  if (!P.parameters) return P;
  /** The four dated fee parameters, picked in their policy order. @type {{penalty:Dated<{percent:number}>[],jail:Dated<{floorCents:number,percent:number}>[],crimeLab:Dated<{cents:number}>[],court:Dated<{cents:number}>[]}} */
  const parameters = P.parameters;
  const values = {
    penalty: pick(parameters.penalty),
    jail: pick(parameters.jail),
    crimeLab: pick(parameters.crimeLab),
    court: pick(parameters.court),
  };
  /** @type {(ScheduleRow & {ordinance:string,versions:Dated<ScheduleRow>[]})[]} */
  const versionedEntries = P.entries;
  /** @type {(FallbackRow & {versions:Dated<FallbackRow>[]})[]} */
  const versionedFallback = P.fallback;
  let entries, fallback;
  const result = {
    ...P,
    fees: {
      ...P.fees,
      penaltyPercent: values.penalty.percent,
      jailMinimumCents: values.jail.floorCents,
      jailPercent: values.jail.percent,
      crimeLabCents: values.crimeLab.cents,
      courtRates: [{ effectiveDate: values.court.from || "0001-01-01", cents: values.court.cents }],
      ccMaxCents: Math.max(4800, values.court.cents),
    },
    get entries() {
      return (entries ??= versionedEntries.map((e) => ({
        ...e,
        rule: undefined,
        measurements: undefined,
        classification: undefined,
        notice: undefined,
        authorization: undefined,
        ...pick(e.versions),
      })));
    },
    get fallback() {
      return (fallback ??= versionedFallback.map((e) => ({
        ...e,
        rule: undefined,
        measurements: undefined,
        classification: undefined,
        notice: undefined,
        authorization: undefined,
        ...pick(e.versions),
      })));
    },
  };
  if (datedPolicyCache.size >= 128) datedPolicyCache.delete(datedPolicyCache.keys().next().value);
  datedPolicyCache.set(date, result);
  return result;
}

/** @param {RuleFacts} entry @param {ScheduleRule} r @param {Measurements} m */
function ruleMeasurementsValid(entry, r, m) {
  for (const f of entry.measurements || []) {
    if (r.kind === "tree-alternative" && f.key === "diameter" && m.removed === false) continue;
    const v = m[f.key];
    if (f.boolean) {
      if (typeof v !== "boolean") return false;
    } else if (typeof v !== "number" || !Number.isFinite(v) || v < (f.min ?? 0) || v > (f.max ?? Infinity) || (f.whole && !Number.isInteger(v)))
      return false;
  }
  return true;
}

/** @param {RuleFacts} entry @param {unknown} tier @param {Measurements} [measurements] @returns {number|null} */
function ruleBase(entry, tier, measurements = {}) {
  const r = entry.rule,
    m = measurements;
  if (!r) return null;
  if (isTiersRule(r)) return r.amountsCents[Math.min(tierOrdinal(tier), r.amountsCents.length) - 1];
  if (!ruleMeasurementsValid(entry, r, m)) return null;
  if (isPerInchRule(r)) return measured(m.diameter) * r.perInchCents;
  if (isTreeAlternativeRule(r)) return m.removed ? measured(m.diameter) * r.perInchCents : r.offenseCents;
  if (isTreeIncrementRule(r))
    return (
      r.initialCents +
      Math.min(measured(m.diameter), r.threshold) * r.firstInchCents +
      Math.max(0, measured(m.diameter) - r.threshold) * r.laterInchCents
    );
  if (isBuildingDurationRule(r))
    return r[measured(m.area) >= r.areaThreshold ? "largeCents" : "smallCents"][measured(m.days) >= r.daysThreshold ? 1 : 0];
  if (isBandsRule(r)) {
    const n = measured(m[r.field]);
    return (
      r.bands.find((b) => (b.minExclusive ? n > b.min : n >= b.min) && (b.max == null || (b.maxInclusive ? n <= b.max : n < b.max)))?.cents ?? null
    );
  }
  return null;
}
