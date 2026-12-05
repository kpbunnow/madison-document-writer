/* Accela import comparison: source warnings, dates, Snow origin and case differences (moved from accela_import.js in original order). */
import {
  snowInspectionDate,
  issuedInspectionDate,
  initialInspectionDate,
  manualInspectionDate,
  snowImportStatus,
  snowImportDate,
  importInspectorDifference,
} from "./accela_import_rules.js";
import { originalNotice, docsFor } from "./writer_queries.js";
import { validISO } from "./calendar.js";
import { cleanOwnerAddress } from "./mailing_rules.js";

export function importedSourceWarnings({ c, p, ACC_LABEL, par, services }) {
  c.conflicts.forEach((x) =>
    p.blockers.push("The report gives two different values for " + ACC_LABEL(x.f) + ' on this case: "' + x.a + '" and "' + x.b + '"'),
  );
  if (!p.f.address) p.blockers.push("The report has no site address for this case");
  if (!/^CB\d{4}-\d{3}-\d{5}$/.test(c.number)) p.warnings.push("Case number " + c.number + " does not follow the usual CB2026-000-00000 pattern");
  if (par.warn) p.warnings.push(par.warn);
  const inits = c.rows.filter((x) => x.typeKey === "initial" && x.date);
  p.initial = inits[0] || null;
  if (inits.length > 1)
    p.warnings.push("The report lists " + inits.length + " initial inspections — the earliest, " + services.fmtDate(inits[0].date) + ", is used");
}

export function retainedInspectionDate({ p, k, services }) {
  p.date = k.date;
  p.time = k.time || "";
  p.warnings.push("The report has no Initial Inspection row — the case keeps its initial inspection of " + services.fmtDate(k.date));
}

export const importDateRules = [
  { id: "snowInspectionDate", applies: ({ snowCase, row }) => snowCase && row, apply: (context) => snowInspectionDate(context) },
  { id: "issuedInspectionDate", applies: ({ k }) => k && originalNotice(k.id), apply: (context) => issuedInspectionDate(context) },
  { id: "initialInspectionDate", applies: ({ p }) => p.initial, apply: (context) => initialInspectionDate(context) },
  { id: "retainedInspectionDate", applies: ({ k }) => k && validISO(k.date), apply: (context) => retainedInspectionDate(context) },
  { id: "manualInspectionDate", applies: () => true, apply: (context) => manualInspectionDate(context) },
];

export function snowImportOrigin({ k, src, services, p }) {
  if (k && src && !services.snow.is(src)) p.blockers.push("Snow removal cases cite only MGO 10.28. Create a separate case for other violations.");
  else
    p.blockers = p.blockers.filter(
      (t) =>
        !t.startsWith("This case is completed.") &&
        !t.startsWith("This case already exists.") &&
        !t.startsWith("The initial inspection belongs") &&
        !t.startsWith("No existing case was found."),
    );
}

export function snowImportReadiness({ snowCase, p, k, src, services, row }) {
  if (snowCase) {
    p.next = "snow";
    snowImportOrigin({ k, src, services, p });
    snowImportStatus({ row, p });
    snowImportDate({ row, p, k });
  }
}

export function importInspectionDifferences({ p, k, services, row }) {
  if (p.date && (k.date !== p.date || (k.time || "") !== p.time))
    p.diff.push({
      l: "Initial inspection",
      was: services.fmtDate(k.date) + " " + services.fmtTime(k.time || ""),
      now: services.fmtDate(p.date) + " " + services.fmtTime(p.time),
    });
  importInspectorDifference({ row, k, p });
}

export function existingImportDifferences({ k, p, services, row, c, accNorm }) {
  if (k.address !== p.f.address)
    p.warnings.push(
      "The case is on file as " +
        k.address +
        "; the report reads " +
        p.f.address +
        ". The address on file is kept so the case keeps writing to its own case file.",
    );
  const show = (v) => (Array.isArray(v) ? v.join(" / ") : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v || ""));
  const cmp = [
    ["siteCity", "City, state, ZIP"],
    ["parcel", "Parcel"],
    ["description", "Case description"],
    ["owner", "Owner"],
    ["ownerAddr", "Owner mailing address"],
    ["historic", "Historic district"],
    ["historicDistrict", "District name"],
    ["landmark", "Landmark"],
  ];
  cmp.forEach(([f, l]) => {
    // A saved case may still hold a repeated report line; that alone is not a change in the owner's address.
    const was = f === "ownerAddr" ? cleanOwnerAddress(k[f]) : k[f];
    if (show(was) !== show(p.f[f])) p.diff.push({ l: l, was: show(k[f]), now: show(p.f[f]) });
  });

  // where Accela and the record disagree
  importInspectionDifferences({ p, k, services, row });
  const live = docsFor(k.id).filter((d) => !d.draft && !d.void && !d.superseded);
  [
    ["citation", "Citation", "citation"],
    ["official notice", "Official Notice", "notice"],
  ].forEach(([s, label, ty]) => {
    const a = c.rows.filter((x) => accNorm(x.status) === s).length,
      m = live.filter((d) => d.type === ty).length;
    if (a > m) p.warnings.push("Accela shows " + a + " " + label + (a === 1 ? "" : "s") + " on this case; the case file has " + m);
  });
}

export function importCaseDifferences({ k, p, services, row, c, accNorm }) {
  if (k) {
    existingImportDifferences({ k, p, services, row, c, accNorm });
  }
}
