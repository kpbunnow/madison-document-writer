// @ts-check
/* Catalog authority and device review state; initialization remains in core. */
import { WriterState } from "./state.js";

/** Frozen accessor shape; setters still write the current backing store.
 * @type {Pick<import("./state.js").WriterStore, "CATALOG_AT" | "CATALOG_ERROR" | "CATALOG_EVENTS" | "CATALOG_FORMS" | "CATALOG_FROM_CACHE" | "CATALOG_VERIFIED">} */
export const catalogState = Object.freeze({
  get CATALOG_AT() {
    return WriterState.CATALOG_AT;
  },
  /** @param {import("./state.js").WriterStore["CATALOG_AT"]} value */
  set CATALOG_AT(value) {
    WriterState.CATALOG_AT = value;
  },
  get CATALOG_ERROR() {
    return WriterState.CATALOG_ERROR;
  },
  /** @param {import("./state.js").WriterStore["CATALOG_ERROR"]} value */
  set CATALOG_ERROR(value) {
    WriterState.CATALOG_ERROR = value;
  },
  get CATALOG_EVENTS() {
    return WriterState.CATALOG_EVENTS;
  },
  /** @param {import("./state.js").WriterStore["CATALOG_EVENTS"]} value */
  set CATALOG_EVENTS(value) {
    WriterState.CATALOG_EVENTS = value;
  },
  get CATALOG_FORMS() {
    return WriterState.CATALOG_FORMS;
  },
  /** @param {import("./state.js").WriterStore["CATALOG_FORMS"]} value */
  set CATALOG_FORMS(value) {
    WriterState.CATALOG_FORMS = value;
  },
  get CATALOG_FROM_CACHE() {
    return WriterState.CATALOG_FROM_CACHE;
  },
  /** @param {import("./state.js").WriterStore["CATALOG_FROM_CACHE"]} value */
  set CATALOG_FROM_CACHE(value) {
    WriterState.CATALOG_FROM_CACHE = value;
  },
  get CATALOG_VERIFIED() {
    return WriterState.CATALOG_VERIFIED;
  },
  /** @param {import("./state.js").WriterStore["CATALOG_VERIFIED"]} value */
  set CATALOG_VERIFIED(value) {
    WriterState.CATALOG_VERIFIED = value;
  },
});

/** @typedef {import("./state.js").CatalogReview} CatalogReview */
/** @typedef {Pick<CatalogReview,"id"|"key"|"at"|"reviewer"|"wording"|"source">} CatalogText */
/** @param {unknown} value @returns {value is Record<string,unknown>} */
const catalogObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
/** @type {(keyof CatalogText)[]} */
const CATALOG_TEXT_FIELDS = ["id", "key", "at", "reviewer", "wording", "source"];
/** @type {(keyof CatalogText)[]} */
const CATALOG_REQUIRED_TEXT = ["id", "key", "at", "reviewer", "source"];
/** @param {Record<string,unknown>} value @returns {value is Record<string,unknown> & CatalogText} */
const catalogText = (value) => CATALOG_TEXT_FIELDS.every((key) => typeof value[key] === "string");

// Cached reviews are optional last-known facts, never a substitute for the helper's publication check.
/** @param {unknown} e @returns {e is CatalogReview} */
const cachedReview = (e) =>
  !!(
    catalogObject(e) &&
    catalogText(e) &&
    CATALOG_REQUIRED_TEXT.every((k) => e[k].trim()) &&
    typeof e.version === "number" &&
    Number.isInteger(e.version) &&
    e.version > 0 &&
    (e.status === "approved" || e.status === "retired") &&
    Array.isArray(e.ordinances) &&
    e.ordinances.every((x) => typeof x === "string") &&
    (e.replaces === undefined || typeof e.replaces === "string") &&
    (e.status !== "approved" || (e.wording.trim() && e.ordinances.length))
  );

/** @param {(key:string)=>string|null} read */
export function catalogDeviceState(read) {
  /** @type {Pick<import("./state.js").WriterStore,"CATALOG_EVENTS"|"CATALOG_AT"|"CATALOG_VERIFIED"|"CATALOG_FROM_CACHE"|"CATALOG_FORMS"|"CATALOG_ERROR">} */
  const state = { CATALOG_EVENTS: [], CATALOG_AT: "", CATALOG_VERIFIED: false, CATALOG_FROM_CACHE: false, CATALOG_FORMS: {}, CATALOG_ERROR: "" };
  const errors = [];
  try {
    const cache = JSON.parse(read("madison-catalog-events-v1") || "null");
    if (cache !== null) {
      if (!cache || !Array.isArray(cache.events) || !cache.events.every(cachedReview) || (cache.at !== undefined && typeof cache.at !== "string"))
        throw Error("Invalid cached review history");
      state.CATALOG_EVENTS = cache.events;
      state.CATALOG_AT = cache.at || "";
      state.CATALOG_VERIFIED = true;
      state.CATALOG_FROM_CACHE = true;
    }
  } catch {
    errors.push("Saved catalog reviews could not be read; refresh review status before selecting language.");
  }
  // A failed history read must not hide independent unsubmitted review forms.
  try {
    const forms = JSON.parse(read("madison-catalog-forms-v1") || "{}");
    if (!forms || typeof forms !== "object" || Array.isArray(forms)) throw Error("Invalid saved review forms");
    state.CATALOG_FORMS = forms;
    if (Object.values(forms).some((f) => !f || typeof f !== "object" || Array.isArray(f)))
      errors.push("Some saved review forms are unreadable. Their original browser data was retained.");
  } catch {
    errors.push("Saved review forms could not be read. Their original browser data was left unchanged.");
  }
  state.CATALOG_ERROR = errors.join(" ");
  return state;
}
