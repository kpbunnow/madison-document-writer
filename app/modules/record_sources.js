// @ts-check
/* Frozen/correction precedence with an explicit fallback case list; never reads live workspace state. */
import { frozenOf, isSnowCase } from "./document_rules.js";
import { SNOW_TYPE } from "./document_types.js";

/** @typedef {import("./state.js").CaseRecord} CaseRecord */
/** The case a document reads: its correction's, its frozen copy's, or the live case; an empty record when none.
 * @param {import("./contracts.js").DocumentRecord|null|undefined} d @param {CaseRecord[]} cases @returns {Partial<CaseRecord>} */
export const recordCase = (d, cases) => d?.correction?.case || frozenOf(d)?.case || cases.find((k) => k.id === d?.caseId) || {};
/** @param {import("./contracts.js").DocumentRecord|null|undefined} d @param {CaseRecord[]} cases */
export const isSnowDocument = (d, cases) => !!d && (d.caseType === SNOW_TYPE || isSnowCase(recordCase(d, cases)));
