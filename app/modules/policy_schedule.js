// @ts-check
/* Typed reading of the generated citation policy's schedule rules. Each guard checks every field its rule shape uses,
   so pricing reads a rule's numbers only through a matching shape. audit_policy_schedule.js proves that every rule in
   the current generated policy, in every dated version, matches exactly one shape; a malformed row matches none. */

/** @typedef {{kind:"tiers",amountsCents:number[]}} TiersRule */
/** @typedef {{kind:"per-inch",perInchCents:number}} PerInchRule */
/** @typedef {{kind:"tree-alternative",perInchCents:number,offenseCents:number}} TreeAlternativeRule */
/** @typedef {{kind:"tree-increment",initialCents:number,threshold:number,firstInchCents:number,laterInchCents:number}} TreeIncrementRule */
/** @typedef {{kind:"building-duration",areaThreshold:number,daysThreshold:number,largeCents:number[],smallCents:number[]}} BuildingDurationRule */
/** @typedef {{min:number,max?:number|null,minExclusive?:boolean,maxInclusive?:boolean,cents:number}} Band */
/** @typedef {{kind:"bands",field:string,bands:Band[]}} BandsRule */
/** @typedef {{kind:"mandatory"}} MandatoryRule */

/** @param {unknown} value @returns {value is number[]} */
const numberList = (value) => Array.isArray(value) && value.every((n) => typeof n === "number");

/** @param {unknown} rule @param {string} kind @returns {rule is {kind:string}} */
function hasKind(rule, kind) {
  return typeof rule === "object" && rule !== null && "kind" in rule && rule.kind === kind;
}

/** @param {unknown} band @returns {band is Band} */
function isBand(band) {
  return (
    typeof band === "object" &&
    band !== null &&
    "min" in band &&
    typeof band.min === "number" &&
    "cents" in band &&
    typeof band.cents === "number" &&
    (!("max" in band) || band.max == null || typeof band.max === "number")
  );
}

/** @param {unknown} rule @returns {rule is TiersRule} */
export const isTiersRule = (rule) => hasKind(rule, "tiers") && "amountsCents" in rule && numberList(rule.amountsCents);
/** @param {unknown} rule @returns {rule is PerInchRule} */
export const isPerInchRule = (rule) => hasKind(rule, "per-inch") && "perInchCents" in rule && typeof rule.perInchCents === "number";
/** @param {unknown} rule @returns {rule is TreeAlternativeRule} */
export const isTreeAlternativeRule = (rule) =>
  hasKind(rule, "tree-alternative") &&
  "perInchCents" in rule &&
  typeof rule.perInchCents === "number" &&
  "offenseCents" in rule &&
  typeof rule.offenseCents === "number";
/** @param {unknown} rule @returns {rule is TreeIncrementRule} */
export const isTreeIncrementRule = (rule) =>
  hasKind(rule, "tree-increment") &&
  ["initialCents", "threshold", "firstInchCents", "laterInchCents"].every(
    (key) => key in rule && typeof Object.getOwnPropertyDescriptor(rule, key)?.value === "number",
  );
/** @param {unknown} rule @returns {rule is BuildingDurationRule} */
export const isBuildingDurationRule = (rule) =>
  hasKind(rule, "building-duration") &&
  "areaThreshold" in rule &&
  typeof rule.areaThreshold === "number" &&
  "daysThreshold" in rule &&
  typeof rule.daysThreshold === "number" &&
  "largeCents" in rule &&
  numberList(rule.largeCents) &&
  "smallCents" in rule &&
  numberList(rule.smallCents);
/** @param {unknown} rule @returns {rule is BandsRule} */
export const isBandsRule = (rule) =>
  hasKind(rule, "bands") &&
  "field" in rule &&
  typeof rule.field === "string" &&
  "bands" in rule &&
  Array.isArray(rule.bands) &&
  rule.bands.every(isBand);
/** @param {unknown} rule @returns {rule is MandatoryRule} */
export const isMandatoryRule = (rule) => hasKind(rule, "mandatory");

/** Every shape guard, for the parity audit. */
export const RULE_SHAPES = Object.freeze({
  tiers: isTiersRule,
  "per-inch": isPerInchRule,
  "tree-alternative": isTreeAlternativeRule,
  "tree-increment": isTreeIncrementRule,
  "building-duration": isBuildingDurationRule,
  bands: isBandsRule,
  mandatory: isMandatoryRule,
});

/** A measurement as arithmetic reads it: the number, or NaN for a missing value (as arithmetic on undefined gives).
 * @param {unknown} value @returns {number} */
export const measured = (value) => (typeof value === "number" ? value : NaN);
