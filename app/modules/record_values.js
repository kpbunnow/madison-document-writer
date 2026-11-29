// @ts-check
/* JSON snapshot copying and stable event ordering; no live state, UI or persistence. */
/** @template T @param {T} o @returns {T} */
export const clone = (o) => JSON.parse(JSON.stringify(o));

/* JSON keys are data, including __proto__; do not invoke target prototype setters when copying them. */
/** @template {object} T @param {T} target @param {...(object|null|undefined)} sources @returns {T} */
export function assignOwnData(target, ...sources) {
  for (const source of sources) Object.defineProperties(target, Object.getOwnPropertyDescriptors({ ...source }));
  return target;
}

/** @param {object|null|undefined} value @param {string} key @returns {unknown} */
export const ownValue = (value, key) => (value && Object.hasOwn(value, key) ? Reflect.get(value, key) : undefined);

/** @param {{at:string,id:string}} a @param {{at:string,id:string}} b */
export const byTime = (a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0) || (a.id === b.id ? 0 : a.id < b.id ? -1 : 1);

/** @param {Record<string, unknown>} k @returns {Record<string, unknown>} */
export function caseDetails(k) {
  const copy = clone(k);
  delete copy.savedAt;
  return copy;
}

/** @param {unknown} value @returns {string} */
export function stableJSON(value) {
  return JSON.stringify(value, function (/** @type {string} */ key, /** @type {unknown} */ v) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      /** @type {Record<string, unknown>} */
      const out = Object.create(null);
      Object.keys(v)
        .sort()
        .forEach((k) => (out[k] = Reflect.get(v, k)));
      return out;
    }
    return v;
  });
}

/* A citation number as new citations compare it: letter case is ignored, so B2000000001 and b2000000001 are one printed
   citation. Stored numbers are never rewritten. Mirrored by case_store.py citation_number_key. */
/** @param {unknown} number @returns {string} */
export const citationNumberKey = (number) => String(number ?? "").toUpperCase();

/* Whether a number is repeated among these new numbers, or is already on an issued document among docs. */
/** @param {Array<{draft?: boolean, cits?: Record<string, {num?: string}>}>} docs @param {string[]} numbers */
export function citationNumbersTaken(docs, numbers) {
  const keys = numbers.map(citationNumberKey);
  return (
    new Set(keys).size !== keys.length ||
    docs.some((x) => !x.draft && Object.values(x.cits || {}).some((c) => !!c.num && keys.includes(citationNumberKey(c.num))))
  );
}
