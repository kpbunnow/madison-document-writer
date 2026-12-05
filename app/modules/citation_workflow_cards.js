// Citation charge cards: review fields, charge summaries and edit controls, pricing hints and deposit fields.
import { html, raw } from "./screen_html.js";
import { esc as dep_esc, validMoney, money } from "./presentation_format.js";
import { canonicalOrdinance, formatDeposit, CITATION_POLICY } from "./citation_policy.js";
import { recordDay } from "../assets/shared.js";
import { inspAt } from "./inspection_facts.js";
import { validISO } from "./calendar.js";
import { ownValue } from "./record_values.js";
import { depositFault } from "./citation_workflow_deposits.js";

/* Citation review cards. Builders run in the order the card's markup is evaluated, so peer reads keep their order. */
export const reviewField = (i, c, key, label, type = "text", extra = "") =>
  html`<label class="f"><span>${String(label)}</span><input type="${String(type)}" data-review-cit="${raw(dep_esc(i.id))}|${String(key)}" aria-label="${String(label)} for item ${raw(dep_esc(i.no))}" value="${raw(dep_esc(c[key] ?? ""))}" ${raw(extra)}></label>`;

// R59: several sections → a select of exactly those sections with no default; the different-charge path stays secondary.
export function reviewChargeSelect(services, i, c, readonly) {
  const esc = dep_esc;
  const choices = services.chargeChoices(i),
    chosen = canonicalOrdinance(c.ord) || String(c.ord || "").trim(),
    listed = choices.some((x) => x.value === chosen);
  return html`<label class="f"><span>Ordinance</span><select data-review-cit="${raw(esc(i.id))}|ord" aria-label="Ordinance for item ${raw(esc(i.no))}" ${raw(readonly ? "disabled" : "")}><option value="">Choose the charged ordinance</option>${raw(
    choices
      .map((x) => html`<option value="${raw(esc(x.value))}" ${raw(listed && x.value === chosen ? "selected" : "")}>${raw(esc(x.label))}</option>`)
      .join(""),
  )}</select></label>${raw(
    reviewField(
      i,
      { ordOther: listed ? "" : c.ord || "" },
      "ordOther",
      "Different charge — ordinance outside the item’s sections",
      "text",
      readonly ? "readonly" : "",
    ),
  )}`;
}

export const reviewDetail = (key, label, body, open = false) =>
  html`<details data-review-details="${String(key)}" ${raw(open ? "open" : "")}><summary>${String(label)}</summary><div class="charge-detail-body">${raw(body)}</div></details>`;

export const chargeStatus = (request, held, fault) =>
  request ? "Completion required" : held ? "Wording approval required" : fault ? "Review required" : "Deposit ready";

export const chargeResult = (request, held, c) => (request ? "Deposit incomplete" : held ? "Mandatory appearance" : formatDeposit(c.amount));

export function chargeSummary(services, i, c, status, result) {
  const esc = dep_esc;
  return html`<div class="charge-overview"><div><span class="charge-ordinance">${raw(esc(c.ord || "Choose an ordinance"))}</span><p class="charge-description">${raw(esc(c.desc || i.title || "Citation"))}</p><span class="hint">${raw(esc(c.num || "Citation number pending"))} · ${raw(esc(c.tier || "1st"))} offense</span></div><div class="charge-result"><strong>${raw(esc(result))}</strong><span>${raw(esc(status))}</span></div><div class="charge-session"><span class="hint">Court session</span><strong>${raw(esc(c.courtDate ? services.fmtDate(c.courtDate) : "Date required"))} · ${raw(esc(c.courtTime || "Time required"))}</strong><span class="hint">Suggested session; confirm the court-approved schedule.</span></div></div>`;
}

export function chargeChoiceHint(services, i) {
  return services.choosesCharge(i)
    ? html`<p class="hint">Item sections: ${raw(dep_esc(i.sections.join(", ")))}. Choose the one ordinance charged; a charge outside these sections needs its approved source.</p>`
    : "";
}

export function chargeOrdinanceField(services, d, i, c) {
  return services.choosesCharge(i)
    ? reviewChargeSelect(services, i, c, services.snow.is(d))
    : reviewField(i, c, "ord", "Ordinance", "text", services.snow.is(d) ? "readonly" : "");
}

export function scheduledOffenseSelect(i, c, entries) {
  const esc = dep_esc;
  return entries.length > 1
    ? html`<label class="f"><span>Scheduled offense</span><select data-review-cit="${raw(esc(i.id))}|scheduleEntryId" aria-label="Scheduled offense for item ${raw(esc(i.no))}"><option value="">Choose the charged offense</option>${raw(
        entries
          .map(
            (e) => html`<option value="${raw(esc(e.id))}" ${raw(c.scheduleEntryId === e.id ? "selected" : "")}>${raw(esc(e.description))}</option>`,
          )
          .join(""),
      )}</select></label>`
    : "";
}

export function chargeEditFields(services, d, i, c) {
  const entries = CITATION_POLICY.entries.filter((e) => e.ordinance === canonicalOrdinance(c.ord));
  return html`${raw(chargeChoiceHint(services, i))}<div class="grid g2">${raw(chargeOrdinanceField(services, d, i, c))}${raw(reviewField(i, c, "differentChargeSource", "Different charge — approved source / confirmation"))}${raw(
    scheduledOffenseSelect(i, c, entries),
  )}${raw(reviewField(i, c, "desc", "Violation description"))}${raw(reviewField(i, c, "num", "Citation number", "text", d.correction ? "readonly" : ""))}${raw("".concat(reviewField(i, c, "comment", "Violation comment / inspection history", "text", services.snow.is(d) ? "readonly" : "")))}${raw(reviewField(i, c, "statute", "Adopted state statute (if applicable)"))}${raw(reviewField(i, c, "deptId", "Officer ID"))}${raw(reviewField(i, c, "courtDate", "Court date", "date"))}${raw(reviewField(i, c, "courtTime", "Court time", "time"))}${raw(reviewField(i, c, "issued", "Citation issue date", "date", 'max="' + recordDay(services.today) + '"'))}${raw(reviewField(i, { ...c, violDate: c.violDate || inspAt(d).date }, "violDate", "Violation date", "date"))}${raw(reviewField(i, { ...c, violTime: c.violTime || inspAt(d).time }, "violTime", "Violation time", "time"))}</div><p class="hint">Issue date must match the document’s mailed date${raw(d.correction ? " retained from the original action" : "")}. Violation date records the inspection; court date follows issuance.</p>`;
}

export function pricingHint(c, mode, determined) {
  return html`<p class="hint">${raw(
    c.historicalDeposit
      ? "The original deposit is retained for this correction."
      : c.overrideBasis
        ? "This amount has a recorded administrator authorization."
        : determined
          ? "The approved schedule determines this amount."
          : "Use a court-approved amount and record its source.",
  )} ${raw(mode === "total" ? "This total includes assessments; they are not added again." : "")}</p>`;
}

export function depositMethodSelect(i, c, mode, determined) {
  const esc = dep_esc;
  return html`<label class="f"><span>Deposit method</span><select data-review-cit="${raw(esc(i.id))}|depositMode" aria-label="Deposit method for item ${raw(esc(i.no))}" ${raw(c.overrideBasis ? "disabled" : "")}>${raw(
    [
      ["schedule", "Scheduled deposit"],
      ["base", "Approved base + assessments"],
      ["total", "Approved total (assessments included)"],
    ]
      .map(
        ([v, l]) =>
          html`<option value="${String(v)}" ${raw(mode === v ? "selected" : "")} ${raw(determined && v !== "schedule" ? "disabled" : "")}>${String(l)}</option>`,
      )
      .join(""),
  )}</select></label>`;
}

export function depositAmountFields(i, c, mode, determined) {
  return mode === "total"
    ? reviewField(i, c, "amount", "Approved total", "number", 'min="0.01" step="0.01" ' + (determined ? "readonly" : ""))
    : reviewField(i, c, "base", "Base deposit", "number", 'min="0" step="0.01" ' + (mode === "schedule" || determined ? "readonly" : "")) +
        reviewField(i, c, "cc", "Court costs", "number", 'min="15" max="48" step="0.01" ' + (mode === "schedule" || determined ? "readonly" : ""));
}

export function offenseLevelSelect(i, c) {
  const retained = /^[1-9]\d*$/.test(String(c.tierOverride || "")) && Number(c.tierOverride) > 3;
  const options = [
    ["", "Automatic — from citation history"],
    ["1", "First violation"],
    ["2", "Second violation"],
    ["3", "Third violation"],
  ];
  return html`<label class="f"><span>Violation level</span><select data-review-cit="${raw(dep_esc(i.id))}|offenseLevel" aria-label="Violation level for item ${raw(dep_esc(i.no))}" ${raw(c.historicalDeposit ? "disabled" : "")}>${raw(options.map(([value, label]) => html`<option value="${value}" ${raw(String(c.tierOverride || "") === value ? "selected" : "")}>${label}</option>`).join(""))}${raw(retained ? html`<option value="${String(c.tierOverride)}" selected disabled>Existing approved level ${String(c.tierOverride)}</option>` : "")}</select><span class="hint">For a manual level, enter its approved source or reason below to apply the scheduled amount.</span></label>`;
}

export function depositTierFields(i, c, mode) {
  const esc = dep_esc;
  return mode === "schedule"
    ? reviewField(i, c, "tier", "Computed offense tier", "text", "readonly") +
        offenseLevelSelect(i, c) +
        reviewField(i, c, "tierOverrideSource", "Tier override — approved source")
    : html`<label class="f"><span>Offense tier</span><select data-review-cit="${raw(esc(i.id))}|tier" aria-label="Offense tier for item ${raw(esc(i.no))}">${raw(["1st", "2nd", "3rd+"].map((t) => html`<option value="${String(t)}" ${raw(c.tier === t ? "selected" : "")}>${String(t)}</option>`).join(""))}</select></label>${raw(reviewField(i, c, "depositSource", "Approved source / reason"))}`;
}

export function chargeFactors(c) {
  const esc = dep_esc;
  return c.measurements
    ? html`<dl class="charge-factors">${raw(
        Object.entries(c.measurements)
          .map(
            ([key, value]) =>
              html`<div><dt>${raw(
                esc(
                  {
                    area: "Building area (square feet)",
                    days: "Days of noncompliance",
                    diameter: "Tree diameter (inches)",
                    removed: "Tree removed",
                  }[key] || key,
                ),
              )}</dt><dd>${raw(esc(value === true ? "Yes" : value === false ? "No" : value))}</dd></div>`,
          )
          .join(""),
      )}</dl>`
    : "";
}

export function pricingDetails(services, d, i, c, mode, determined) {
  const esc = dep_esc;
  return html`${raw(pricingHint(c, mode, determined))}<div class="grid g2">${raw(depositMethodSelect(i, c, mode, determined))}${raw(
    "".concat(depositAmountFields(i, c, mode, determined)),
  )}${raw("".concat(depositTierFields(i, c, mode)))}</div>${raw(
    c.reconfirmDeposit
      ? html`<button class="btn" data-confirm-deposit="${raw(esc(d.id))}|${raw(esc(i.id))}">Confirm current approved deposit</button>`
      : "",
  )}<p class="hint" data-deposit-schedule="${raw(esc(i.id))}">${raw(esc(services.citationPricing.hint(d, i, c)))}</p>${raw(chargeFactors(c))}<p class="hint" data-deposit-breakdown="${raw(esc(i.id))}">${raw(
    mode !== "total" && validMoney(c.base) && validISO(c.pricedOn || c.issued)
      ? services
          .feeLines(c.base, c.cc, c.pricedOn || c.issued)
          .rows.map((row) => esc(row.k) + ": $" + money(row.v))
          .join(" · ")
      : "",
  )}</p>`;
}

export function chargeCardHTML(i, c, request, held, fault, summary, body) {
  const esc = dep_esc;
  return html`<fieldset class="citation-editor charge-card" data-charge="${raw(esc(i.id))}" ${raw(request ? 'data-deposit-request="' + esc(i.id) + '"' : "")}><legend>Item ${raw(esc(i.no))} · ${raw(esc(i.title || "Citation"))}</legend>${raw(summary)}${raw(
    held
      ? html`<p class="banner alert charge-hold">Issuance on hold. Division-approved defendant instructions are required. Save this draft and request wording approval.</p>`
      : "",
  )}${raw(
    !request
      ? html`<p class="deposit-summary ${raw(fault ? "charge-fault" : "")}" data-deposit-summary="${raw(esc(i.id))}">${raw(
          "".concat(esc(held ? "Mandatory appearance · wording approval required" : fault || "Total cash deposit: " + formatDeposit(c.amount))),
        )}</p>`
      : "",
  )}${raw(body)}</fieldset>`;
}

export function chargeCard(services, d, i) {
  const request = ownValue(d.depositRequests, i.id),
    c = ownValue(d.cits, i.id) || request;
  if (!c) return "";
  const mode = c.depositMode || "schedule",
    fault = request ? request.reason : depositFault(services, c, d, i),
    determined = !request && services.citationPricing.determined(d, i, c);
  const held = !!c.mandatoryAppearance;
  const summary = chargeSummary(services, i, c, chargeStatus(request, held, fault), chargeResult(request, held, c));
  let body = "";
  if (request) {
    body = services.depositStep.form(d, i, request);
  } else {
    body += reviewDetail("charge", "Edit charge and dates", chargeEditFields(services, d, i, c));
    body += reviewDetail("pricing", "Pricing details and authorization", pricingDetails(services, d, i, c, mode, determined), !!fault && !held);
  }
  return chargeCardHTML(i, c, request, held, fault, summary, body);
}
