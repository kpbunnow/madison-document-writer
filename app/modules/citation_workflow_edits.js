// Citation field edits: ordinance, deposit mode, offense level and fee updates, with their refusals and follow-up.
import { parseDate, parseTime, validISO } from "./calendar.js";
import { refreshDraftPricing, cents, CITATION_POLICY } from "./citation_policy.js";
import { validMoney, money } from "./presentation_format.js";
import { ownValue } from "./record_values.js";

/* Construction is inert; dependencies and the live date are read at operation time. */
export function normalizeCitationFieldValue(field, value) {
  if (["courtDate", "issued", "violDate"].includes(field)) value = parseDate(value) || String(value || "").trim();
  if (["courtTime", "violTime"].includes(field)) value = parseTime(value) || String(value || "").trim();
  return value;
}

export function editCitationOrdinance(services, d, id, c, value, phase) {
  if (phase === "input") {
    if (!Object.prototype.hasOwnProperty.call(c, "ordEditingFrom")) c.ordEditingFrom = c.ord;
    c.ord = String(value || "");
    if (d.correction) d.correction.reviewed = false;
    return;
  }
  if (Object.prototype.hasOwnProperty.call(c, "ordEditingFrom")) c.ord = c.ordEditingFrom;
  delete c.ordEditingFrom;
  // Nothing priced, measured or approved for the previous charge carries over to the new one.
  if (services.changeCharge(d, id, value) && d.correction) d.correction.reviewed = false;
  return;
}

export function rejectCitationFieldEdit(services, d, c, field, value) {
  if (["tierOverride", "tierOverrideSource"].includes(field) && !String(value || "").trim()) {
    delete c[field];
    refreshDraftPricing(services.citationPricing, d);
    return true;
  }
  if (field === "amount" && !(cents(value) > 0)) {
    c.depositEditInvalid = true;
    c.reconfirmDeposit = true;
    return true;
  }
  return false;
}

export function editCitationDepositMode(services, d, id, c, value) {
  if (value !== "schedule" && c.resolvedVia && !c.resolvedVia.startsWith("approved-")) delete c.depositSource;
  delete c.assessments;
  if (value === "schedule") services.applyDeposit(d, id, c.ord);
  else {
    if (value === "base" && validMoney(c.base) && validMoney(c.cc) && validISO(c.pricedOn || c.issued)) {
      const lines = services.feeLines(c.base, c.cc, c.pricedOn || c.issued);
      c.amount = money(lines.total);
      c.assessments = lines.cents;
    }
    c.reconfirmDeposit = String(c.depositSource || "").trim().length < 10;
  }
}

export function updateCitationFees(services, c, field) {
  if (["base", "cc"].includes(field) && c.depositMode !== "total") {
    const lines =
      validMoney(c.base) && validMoney(c.cc) && validISO(c.pricedOn || c.issued) ? services.feeLines(c.base, c.cc, c.pricedOn || c.issued) : null;
    if (lines) {
      c.amount = money(lines.total);
      c.assessments = lines.cents;
    } else c.reconfirmDeposit = true;
  }
}

export function confirmEditedDepositBasis(services, d, c, field) {
  if (
    ["base", "cc", "amount", "depositSource"].includes(field) &&
    c.depositMode !== "schedule" &&
    !c.depositEditInvalid &&
    validMoney(c.amount) &&
    String(c.depositSource || "").trim().length >= 10 &&
    (c.depositMode === "total" || (validMoney(c.base) && validMoney(c.cc)))
  ) {
    delete c.reconfirmDeposit;
    c.resolvedVia = "approved-" + c.depositMode;
    c.pricedOn = services.citationPricingDate(c, d);
    c.policyVersionHash = CITATION_POLICY.versionHash;
  }
}

// The citation being edited; a charge still awaiting its deposit basis is edited on its request.
export const citationEditTarget = (d, id, field) => ownValue(d.cits, id) || (field === "ord" ? ownValue(d.depositRequests, id) : null);

// What an accepted citation field edit changes next: its markers, the pricing it depends on, fees and review.
export function afterCitationFieldEdit(services, { d, id, c, field, value }) {
  if (field === "amount") delete c.depositEditInvalid;
  if (field === "issued") delete c.issuedAutomatic;
  if (field === "desc") c.descEdited = true;
  if (["violDate", "issued", "scheduleEntryId", "tierOverride", "tierOverrideSource"].includes(field))
    refreshDraftPricing(services.citationPricing, d);
  if (field === "depositMode") editCitationDepositMode(services, d, id, c, value);
  updateCitationFees(services, c, field);
  confirmEditedDepositBasis(services, d, c, field);
  if (d.correction) d.correction.reviewed = false;
}

export function editOffenseLevel(services, d, c, value) {
  if (!d.draft || d.pendingAmendment || c.historicalDeposit || services.isLocked(d)) return;
  if (!["", "1", "2", "3"].includes(value)) return;
  if (value) c.tierOverride = value;
  else {
    delete c.tierOverride;
    delete c.tierOverrideSource;
  }
  refreshDraftPricing(services.citationPricing, d);
  if (d.correction) d.correction.reviewed = false;
}
