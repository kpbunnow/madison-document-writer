// Violation rows for the case projection: each violation's type, visits, document history, completion and citation closure.
import { LIBRARY as DEFAULT_LIBRARY } from "./data/library.js";
import { citationOnlyItem, citationOnlyClosed, citationOnlyFollowup } from "./citation_disposition.js";
import { issuedDay, starts, ends } from "./case_projection_dates.js";
import { supplemental } from "./document_rules.js";
import { recordDay } from "../assets/shared.js";
import { clone } from "./record_values.js";

export const libType = (e, how) => ({
  key: e.cl.code + "/" + e.g.code + "/" + e.it.o,
  label: e.cl.name + " \u203a " + e.g.name + " \u203a " + e.it.t,
  how: how,
});

export function libEntry(key, LIBRARY = DEFAULT_LIBRARY) {
  if (!key) return null;
  const cl = LIBRARY.find((x) => x.code === key.c),
    g = cl && cl.groups.find((x) => x.code === key.g),
    it = g && g.items.find((x) => x.o === key.o);
  return it ? { cl: cl, g: g, it: it } : null;
}

export function reportSectionSignature(sections) {
  // R61 display punctuation must not reclassify legacy items without library IDs.
  return sections.map((s) => (s === "27.05(2)(g)2" ? "27.05(2)(g)2." : s)).join("|");
}

export function violationType(it, LIBRARY = DEFAULT_LIBRARY) {
  const e = libEntry(it.lib, LIBRARY);
  if (e) return libType(e, "library");
  const t = String(it.title || "").trim(),
    s = reportSectionSignature(it.sections || []),
    hits = [];
  LIBRARY.forEach((cl) =>
    cl.groups.forEach((g) =>
      g.items.forEach((x) => {
        if (String(x.t).trim() === t && reportSectionSignature(x.s || []) === s) hits.push({ cl: cl, g: g, it: x });
      }),
    ),
  );
  if (hits.length === 1) return libType(hits[0], "matched");
  const s0 = (it.sections || [])[0] || "";
  return { key: "unclassified/" + s0, label: "Unclassified: " + (s0 || "no ordinance"), how: "section" };
}

/* What the visits say about one numbered item, in visit order. */
export function applyVisitResult(outcome, r, res) {
  if (!res.carried) {
    outcome.n++;
    outcome.last = res.oc;
  }
  if (res.oc === "corrected") {
    if (!outcome.done) {
      outcome.done = true;
      outcome.doneOn = res.on || r.date || "";
    }
  } else if (!res.carried) {
    outcome.done = false;
    outcome.doneOn = "";
  }
}

export function visitOutcome(visits, noOf, no) {
  const outcome = { done: false, doneOn: "", last: "", n: 0 };
  visits.forEach((r) =>
    Object.keys(r.results || {}).forEach((id) => {
      if (noOf[r.sourceDocId + ":" + id] !== no) return;
      const res = r.results[id];
      if (!res || !res.oc) return;
      applyVisitResult(outcome, r, res);
    }),
  );
  return outcome;
}

export function citationDispositionDay(docs, no, currentOnly = false) {
  const source = docs.find(
    (d) =>
      d.type === "citation" &&
      d.issuanceGroup &&
      !d.fromReinspId &&
      (!currentOnly || (!d.void && !d.superseded)) &&
      d.items.some((item) => String(item.no) === no && citationOnlyItem(item)),
  );
  return source ? issuedDay(source) : "";
}

export function citationClosureDay(d, docs) {
  const root = docs.find((item) => item.id === (d.revision?.rootId || d.id)) || d;
  return citationOnlyClosed({ ...root, void: false, superseded: false }) ? issuedDay(root) : starts(d);
}

export function documentHistory(docs, no, LIBRARY) {
  return docs
    .filter((d) => !supplemental(d))
    .map((d) => {
      const item = d.items.find((x) => String(x.no || "") === no);
      return item
        ? {
            docId: d.id,
            issued: starts(d),
            effectiveFrom: starts(d),
            effectiveTo: ends(d),
            void: !!d.void,
            voidAt: d.void ? recordDay(d.void.at) : "",
            done: !!item.done,
            doneOn: item.doneOn || "",
            withdrawn: !!item.withdrawn,
            due: item.due || "",
            ...(citationOnlyItem(item) && (d.type === "citation" || citationOnlyFollowup(d)) && citationDispositionDay(docs, no)
              ? { citationClosedOn: citationDispositionDay(docs, no) }
              : {}),
            title: item.title || "",
            sections: item.sections || [],
            ...violationType(item, LIBRARY),
          }
        : null;
    })
    .filter(Boolean);
}

export function visitHistory(docs, visits, no, LIBRARY) {
  const entries = [];
  visits
    .filter((r) => !docs.some((d) => !supplemental(d) && d.fromReinspId === r.id))
    .forEach((r) => {
      const parent = docs.find((d) => d.id === r.sourceDocId),
        sourceItem = parent?.items.find((i) => String(i.no) === no),
        res = sourceItem && r.results[sourceItem.id];
      if (res && !(citationOnlyItem(sourceItem) && res.carried))
        entries.push({
          docId: r.id,
          issued: r.date,
          effectiveFrom: r.date,
          effectiveTo: "",
          done: res.oc === "corrected",
          doneOn: res.oc === "corrected" ? res.on || r.date : "",
          withdrawn: !!sourceItem.withdrawn,
          due: sourceItem.due || "",
          title: sourceItem.title || "",
          sections: sourceItem.sections || [],
          ...violationType(sourceItem, LIBRARY),
        });
    });
  return entries;
}

/* The continuing item's completion overrides the visit outcome when the last items still carry this violation. */
export function projectedCompletion(ctx, lastItems, visits, x, no, outcome) {
  const { done, doneOn } = outcome;
  if (!x) return { done, doneOn };
  // The context belongs to one summary; preserve the first computation's place in validation order.
  if (!Object.hasOwn(ctx, "continuingItems")) ctx.continuingItems = continuingItemsForVisits(lastItems, visits);
  const projected = ctx.continuingItems.find((i) => String(i.no) === no) || x;
  return { done: !!projected.done, doneOn: projected.done ? projected.doneOn || doneOn : "" };
}

export function violationHistory(docs, visits, no, LIBRARY) {
  const history = documentHistory(docs, no, LIBRARY);
  history.push(...visitHistory(docs, visits, no, LIBRARY));
  return history.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}

export const citationClosure = (current, docs, no) =>
  citationOnlyItem(current) && citationDispositionDay(docs, no, true) ? { citationClosedOn: citationDispositionDay(docs, no, true) } : {};

export const dueOf = (x, it) => (x ? x.due || "" : it.due || "");

export function violationRow(ctx, it) {
  const { docs, visits, noOf, lastItems, citations, LIBRARY } = ctx;
  const no = String(it.no || "");
  const outcome = visitOutcome(visits, noOf, no);
  const x = lastItems && lastItems.items.find((i) => String(i.no || "") === no);
  const { done, doneOn } = projectedCompletion(ctx, lastItems, visits, x, no, outcome);
  const history = violationHistory(docs, visits, no, LIBRARY);
  const current = x || it,
    ty = violationType(current, LIBRARY);
  return {
    dueExempt: current.dueExempt || "",
    ...citationClosure(current, docs, no),
    no: no,
    title: current.title || "",
    sections: (current.sections || []).slice(),
    type: ty.key,
    typeLabel: ty.label,
    withdrawn: !!current.withdrawn,
    withdrawalReason: current.withdrawalReason || "",
    typeHow: ty.how,
    history: history,
    due: dueOf(x, it),
    done: done,
    doneOn: doneOn,
    lastOutcome: outcome.last,
    visits: outcome.n,
    cited: citations.filter((c) => c.no === no).length,
  };
}

export function continuingItemsForVisits(source, visits) {
  const rows = clone(source.items || []);
  visits
    .filter((r) => !r.draft && r.sourceDocId === source.id)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.recordedAt || "").localeCompare(String(b.recordedAt || "")))
    .forEach((r) =>
      rows.forEach((i) => {
        const res = r.results?.[i.id];
        if (res?.oc === "corrected") {
          i.done = true;
          i.doneOn = res.on || r.date;
        } else if (res && res.oc !== "withdrawn" && !i.done) {
          i.done = false;
          i.doneOn = "";
        }
      }),
    );
  return rows;
}
