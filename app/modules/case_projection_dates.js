// Document dates and issuers as the case projection reads them.
import { recordDay } from "../assets/shared.js";

/* Summary phases. Statement order matches the original, so the first refusing expression is unchanged.
   The Python helper mirrors these (document_facts, case_status, active_visits, ...); change them together. */
export const issuedDay = (d) => (d.revision && (d.revision.actionDate || d.revision.originalIssued)) || d.mailed || recordDay(d.issuedAt);

export const starts = (d) => (d.revision ? recordDay(d.issuedAt) : d.mailed || recordDay(d.issuedAt));

export const ends = (d) => [d.void && recordDay(d.void.at), d.superseded && recordDay(d.superseded.at)].filter(Boolean).sort()[0] || "";

export const issuedBy = (d, nameOf) => (d.frozen && d.frozen.inspector ? d.frozen.inspector.name : nameOf(d.issuedBy));
