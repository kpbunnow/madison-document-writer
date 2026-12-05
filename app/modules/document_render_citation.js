// Citation faces: fields, amounts, court details and the five printed face parts.
import { esc, BOXY, BOXN, money } from "./presentation_format.js";
import { formatDollarsOnLegacyReprints, formatDeposit, CITATION_POLICY, cents } from "./citation_policy.js";
import { globalCourt, globalCourtInstructions, globalCourtContact } from "./document_types.js";
import { frozenOf, citationCopiesFor } from "./document_rules.js";
import { printedDefendantLines } from "./document_render_mailing.js";

export function renderCitField(services, d, iid, f, ph, locked) {
  const raw = ((d.cits || {})[iid] || {})[f] ?? "";
  const v = ["courtDate", "issued"].includes(f)
    ? services.fmtDate(raw)
    : f === "courtTime"
      ? services.fmtTime(raw)
      : f === "ord" && d.authoringVersion >= 8
        ? String(raw).replace(/^SPS(?=\d)/, "SPS ")
        : raw;
  return (
    '<span class="ed cf" ' +
    `${locked ? "" : 'contenteditable="true"'}` +
    ' data-cit="' +
    `${esc(iid)}` +
    "|" +
    `${esc(f)}` +
    '" data-ph="' +
    `${esc(ph)}` +
    '">' +
    `${esc(v)}` +
    "</span>"
  );
}

export function renderCitAmount(d, it) {
  // Rendering retained documents never recalculates or changes their evidence.
  const amount = ((d.cits || {})[it.id] || {}).amount;
  return d.authoringVersion >= 7 || formatDollarsOnLegacyReprints ? formatDeposit(amount) : String(amount ?? "");
}

// The court printed on the face: the frozen one, else the current court (room and label from authoring 9).
export function citationCourt(source, d) {
  return (
    source.court ||
    (d.authoringVersion >= 9 ? { ...globalCourt(), room: "RM#203,", caseNumberLabel: CITATION_POLICY.mc2000CaseNumberLabel } : globalCourt())
  );
}

export const citationNeedsDeposit = (d, x) =>
  !(d.authoringVersion >= 8 && d.cits?.[x.id]?.mandatoryAppearance) && !(cents(d.cits?.[x.id]?.amount) > 0);

export function renderCitationFaces(services, d, locked) {
  locked = true;
  const source = frozenOf(d) || {},
    COURT = citationCourt(source, d),
    CIT_COPIES = citationCopiesFor(d),
    CIT_INSTRUCTIONS = source.courtInstructions || globalCourtInstructions(),
    COURT_CONTACT = source.courtContact || globalCourtContact();

  const k = services.docCase(d),
    i = services.docInsp(d);
  const cited = d.items.filter((x) => x.cite && !x.withdrawn);
  if (cited.some((x) => citationNeedsDeposit(d, x)))
    return (
      '<p class="banner alert no-print">Citation needs deposit. <button class="btn" data-open-deposit="' +
      esc(d.id) +
      '">Complete deposit</button></p>'
    );
  if (!cited.length) return "";
  if (d.draft && cited.some((it) => d.cits?.[it.id]?.mandatoryAppearance))
    return (
      '<p class="banner alert no-print">Mandatory-appearance citation preview i' +
      "s on hold until the division approves defendant instructions. Your draft" +
      " is retained.</p>"
    );
  const addr = printedDefendantLines(d, k).slice(1).join(", ");
  const face = (it, copy) => {
    const c = (d.cits || {})[it.id] || {};
    return citationFaceHTML(services, { d, it, copy, c, locked, k, i, addr, COURT, CIT_INSTRUCTIONS, COURT_CONTACT });
  };
  return cited.map((it) => CIT_COPIES.map((cp) => face(it, cp)).join("")).join("");
}

export function citationFaceHTML(services, face) {
  return (
    citationFacePart1(services, face) +
    citationFacePart2(services, face) +
    citationFacePart3(services, face) +
    citationFacePart4(services, face) +
    citationFacePart5(services, face)
  );
}

export function citationFaceClasses(services, d) {
  return (
    `${d.authoringVersion >= 9 ? " cit-v9" : ""}` +
    "" +
    `${d.authoringVersion >= 9 && services.snow.is(d) ? " cit-snow" : ""}` +
    "" +
    `${d.authoringVersion >= 7 || formatDollarsOnLegacyReprints ? " cit-dollar" : ""}`
  );
}

// A mandatory appearance, as recorded from the given authoring version on.
export const citationMandatory = (d, c, fromVersion) => d.authoringVersion >= fromVersion && c.mandatoryAppearance;

export const citationCourtHour = (services, c) => +(services.parseTime(c.courtTime) || "00:00").slice(0, 2);

// Citation face, part 1 of 5 (concatenated in order by citationFaceHTML).
export function citationFacePart1(services, face) {
  const { d, it, c, locked, COURT } = face;
  return (
    '<section class="cit' +
    citationFaceClasses(services, d) +
    '"><div class="cit-form">\n\n    <div class="cit-bar">\n      <div class="ci' +
    't-idbar"><span class="cit-no">' +
    `${renderCitField(services, d, it.id, "num", "Citation number", locked)}` +
    '</span>\n        <span class="cit-title">WISCONSIN UNIFORM MUNICIPAL<br>C' +
    'OURT CITATION AND COMPLAINT</span></div>\n      <div class="cit-juv">' +
    `${BOXY}` +
    ' Juvenile</div>\n      <div class="cit-dep"><div class="cit-dep-l">Deposi' +
    't Permitted</div>\n        <div class="amt' +
    `${citationMandatory(d, c, 9) ? " cit-mandatory" : ""}` +
    '">' +
    "".concat(esc(citationMandatory(d, c, 9) ? "NONE – MANDATORY APPEARANCE" : renderCitAmount(d, it))) +
    '</div></div>\n      <div class="cit-tender"><div>' +
    `${BOXY}` +
    " Cash</div><div>" +
    `${BOXY}` +
    ' Card</div></div>\n      <div class="cit-cfu">(For court use only)</div>\n' +
    '    </div>\n\n    <div class="cit-cols">\n      <div class="cit-l">\n       ' +
    ' <div class="cit-h">You Are Notified To Appear</div>\n        <div class=' +
    '"cit-sm">Is this a mandatory appearance? &nbsp; ' +
    `${citationMandatory(d, c, 8) ? BOXN : BOXY}` +
    " Yes &nbsp; " +
    `${citationMandatory(d, c, 8) ? BOXY : BOXN}` +
    ' No</div>\n        <div class="cit-sm">(Read the reverse side of this cit' +
    'ation for court information)</div>\n        <div class="cit-dt"><b>Date:<' +
    "/b>" +
    `${renderCitField(services, d, it.id, "courtDate", "00/00/0000", locked)}` +
    '</div>\n        <div class="cit-dt"><b>Time:</b>' +
    `${renderCitField(services, d, it.id, "courtTime", "09:30 AM", locked)}` +
    "\n          <span>" +
    `${citationCourtHour(services, c) < 12 ? BOXN : BOXY}` +
    " AM &nbsp; " +
    `${citationCourtHour(services, c) >= 12 ? BOXN : BOXY}` +
    ' PM</span></div>\n        <div class="cit-court">' +
    `${esc(COURT.name)}` +
    "<br>" +
    `${esc(COURT.room)}` +
    "<br>" +
    `${esc(COURT.addr)}` +
    "<br>" +
    `${esc(COURT.city)}` +
    '</div>\n        <div class="cit-sm">Plaintiff: &nbsp; ' +
    `${BOXN}` +
    " City &nbsp; " +
    `${BOXY}` +
    " Village &nbsp; " +
    `${BOXY}` +
    ' Town</div>\n        <div class="cit-sm">OF: MADISON</div>\n      </div>\n ' +
    '     <div class="cit-r">\n        <div class="cit-f"><div class="cit-cell' +
    's"><span class="cit-lab">Defendant Name - Last</span><span class="cit-la'
  );
}

// Citation face, part 2 of 5 (concatenated in order by citationFaceHTML).
export function citationFacePart2(services, face) {
  const { d, it, c, locked, k, addr } = face;
  return (
    'b">First</span><span class="cit-lab">MI</span></div>\n          <div clas' +
    's="v">' +
    `${esc(printedDefendantLines(d, k)[0] || "")}` +
    '</div></div>\n        <div class="cit-f"><div class="cit-cells"><span cla' +
    'ss="cit-lab">Street Address</span><span class="cit-lab">Post Office</spa' +
    'n><span class="cit-lab">State</span><span class="cit-lab">Zip Code</span' +
    '></div>\n          <div class="v">' +
    `${esc(addr)}` +
    '</div></div>\n        <div class="cit-f"><div class="cit-cells"><span cla' +
    'ss="cit-lab">Driver License Number or Other I.D. (specify)</span><span c' +
    'lass="cit-lab">State</span><span class="cit-lab">Exp Yr.</span></div></d' +
    'iv>\n        <div class="cit-f"><div class="cit-cells"><span class="cit-l' +
    'ab">Date of Birth</span><span class="cit-lab">Sex</span><span class="cit' +
    '-lab">Race</span><span class="cit-lab">Height</span><span class="cit-lab' +
    '">Weight</span><span class="cit-lab">Hair</span><span class="cit-lab">Ey' +
    'es</span></div></div>\n        <div class="cit-f"><div class="cit-cells">' +
    '<span class="cit-lab">License Plate Number</span><span class="cit-lab">P' +
    'late Type</span><span class="cit-lab">State</span><span class="cit-lab">' +
    'Exp Yr.</span></div></div>\n        <div class="cit-f" style="border-bott' +
    'om:0"><div class="cit-ord">\n          <div><span class="cit-lab">Defenda' +
    'nt Violated: &nbsp; Ordinance No.</span>\n            <div class="v">' +
    `${renderCitField(services, d, it.id, "ord", "Ordinance number", locked)}` +
    '</div></div>\n          <div><span class="cit-lab">Adopting State Statute' +
    ' No.</span>\n            <div class="v">' +
    `${renderCitField(services, d, it.id, "statute", "", locked)}` +
    "</div></div>\n        </div></div>\n      </div>\n    </div>\n\n    <div clas" +
    's="cit-desc"><span class="cit-lab">Description of Violation</span>\n     ' +
    ' <div class="v">' +
    `${renderCitField(services, d, it.id, "desc", "e.g. IMPROPER MAINTENANCE OF EXTERIOR PROPERTY AREA", locked)}` +
    '</div></div>\n\n    <div class="cit-mid">\n      <div class="cit-mid-l">\n  ' +
    '      <div class="cit-when">\n          <div><div class="cit-cells"><span' +
    ' class="cit-lab">Week Day</span><span class="cit-lab">Month - Day - Year' +
    '</span><span class="cit-lab">Time</span></div>\n            <div class="v' +
    '">' +
    `${esc(services.longDate(c.violDate || services.inspAt(d).date))}` +
    " " +
    `${esc(services.fmtTime(c.violTime || services.inspAt(d).time))}` +
    '</div></div>\n          <div><span class="cit-lab">At:</span> <span class' +
    '="v">' +
    `${esc(k.address || "")}` +
    '</span>\n            <div class="cit-lab" style="margin-top:3px">County: ' +
    '<span class="v">Dane</span></div></div>\n        </div>\n        <div clas' +
    's="cit-served">\n          <div>Citation Served: &nbsp; ' +
    `${BOXY}` +
    " Personally &nbsp;&nbsp; " +
    `${BOXN}` +
    " Mailed to defendant&rsquo;s last known address</div>\n          <div>" +
    `${BOXY}` +
    " Left with person residing at defendant&rsquo;s residence: &nbsp; Name _" +
    "_____________________ &nbsp; Age ____</div>\n        </div>\n      </div>\n" +
    '      <div class="cit-agent"><span class="cit-lab">Registered Agent</spa' +
    'n>\n        <div class="v agent">'
  );
}

export const citationCaseNumberLabel = (d, COURT) =>
  d.authoringVersion >= 9 ? COURT.caseNumberLabel || CITATION_POLICY.mc2000CaseNumberLabel : "Agency Case Number";

// The recorded department ID, else the inspector's badge in an editable field.
export function citationDeptIdHTML(services, d, it, i, locked) {
  return ((d.cits || {})[it.id] || {}).deptId
    ? renderCitField(services, d, it.id, "deptId", "0000", locked)
    : '<span class="ed cf" ' +
        `${locked ? "" : 'contenteditable="true"'}` +
        ' data-cit="' +
        `${esc(it.id)}` +
        '|deptId" data-ph="0000">' +
        `${esc(i.badge || "")}` +
        "</span>";
}

// Citation face, part 3 of 5 (concatenated in order by citationFaceHTML).
export function citationFacePart3(services, face) {
  const { d, it, locked, k, i, COURT } = face;
  return (
    `${
      services
        .agentLines(k, !!d.draft)
        .map((l) => `<div>${esc(l)}</div>`)
        .join("") || "&nbsp;"
    }` +
    '</div></div>\n    </div>\n\n    <div class="cit-sign">\n      <div><span cla' +
    'ss="cit-lab">Print Officer Name</span><div class="v">' +
    `${esc(i.name || "")}` +
    '</div></div>\n      <div><span class="cit-lab">Department</span><div clas' +
    's="v">Building Inspection</div></div>\n      <div><span class="cit-lab">I' +
    '.D. No.</span><div class="v">' +
    "".concat(citationDeptIdHTML(services, d, it, i, locked)) +
    '</div></div>\n      <div><span class="cit-lab">Date Citation Issued</span' +
    '><div class="v">' +
    `${renderCitField(services, d, it.id, "issued", services.fmtDate(d.mailed || ""), locked)}` +
    '</div></div>\n      <div><span class="cit-lab">' +
    "".concat(esc(citationCaseNumberLabel(d, COURT))) +
    '</span><div class="v">' +
    `${esc(k.number || "")}` +
    "</div></div>\n    </div>\n\n    </div>\n    "
  );
}

// One assessment line: dollar-formatted from authoring 8, as a plain amount before.
export const citationAssessmentAmount = (d, cents) =>
  d.authoringVersion >= 8 ? formatDeposit((cents / 100).toFixed(2)) || "$0.00" : "$" + money(cents / 100);

export function citationAssessmentsHTML(d, c) {
  return c.assessments
    ? '<div class="cit-assessments">Base ' +
        "".concat(citationAssessmentAmount(d, c.assessments.base)) +
        " · Penalty " +
        "".concat(citationAssessmentAmount(d, c.assessments.penalty)) +
        " · Jail " +
        "".concat(citationAssessmentAmount(d, c.assessments.jail)) +
        " · Crime lab " +
        "".concat(citationAssessmentAmount(d, c.assessments.crimeLab)) +
        " · Court " +
        "".concat(citationAssessmentAmount(d, c.assessments.court)) +
        "</div>"
    : "";
}

export const citationFootRevision = (d) => (d.revision ? ` · Corrected rev. ${esc(d.revision.number)} · ${esc(d.id)}` : d.draft ? " · DRAFT" : "");

export function citationCommentHTML(services, face) {
  const { d, it, copy, c, locked } = face;
  return copy.comment || (d.authoringVersion === 9 && services.snow.is(d))
    ? '<div class="cit-cmt"><div class="cit-lab">VIOLATION COMMENT:</div>\n     ' +
        ' <span class="ed" ' +
        `${locked ? "" : 'contenteditable="true"'}` +
        ' data-cit="' +
        `${esc(it.id)}` +
        '|comment" data-ph="Inspection history: initial inspection, notice issued' +
        ', reinspection findings">' +
        `${esc(c.comment || "")}` +
        "</span></div>"
    : "";
}

// Citation face, part 4 of 5 (concatenated in order by citationFaceHTML).
export function citationFacePart4(services, face) {
  const { d, copy, c } = face;
  return (
    "".concat(citationAssessmentsHTML(d, c)) +
    '\n    <div class="cit-foot"><span>MC-2000, 02/06' +
    "".concat(citationFootRevision(d)) +
    "</span><span>" +
    `${esc(copy.label)}` +
    "</span></div>\n    " +
    "".concat(citationCommentHTML(services, face)) +
    "\n    "
  );
}

// Citation face, part 5 of 5 (concatenated in order by citationFaceHTML).
export function citationFacePart5(services, face) {
  const { copy, CIT_INSTRUCTIONS, COURT_CONTACT } = face;
  return (
    "".concat(
      copy.record
        ? '<div class="cit-rec">\n      <div class="cit-rec-h">' +
            `${esc(copy.record)}` +
            '</div>\n      <div class="cit-rec-g">\n        <div>\n          <div class=' +
            '"cit-rec-f">Date of Disposition</div>\n          <div class="cit-rec-f">P' +
            'LEA:</div>\n          <div class="cit-rec-o">' +
            `${BOXY}` +
            " Guilty &nbsp; " +
            `${BOXY}` +
            " No Contest &nbsp; " +
            `${BOXY}` +
            ' Not Guilty</div>\n          <div class="cit-rec-f">Other Disposition:</d' +
            'iv>\n          <div class="cit-rec-f last">Court Officer:</div>\n        <' +
            '/div>\n        <div>\n          <div class="cit-rec-f">FINDING:</div>\n    ' +
            '      <div class="cit-rec-o">' +
            `${BOXY}` +
            " Guilty &nbsp;&nbsp; " +
            `${BOXY}` +
            ' Dismissed</div>\n          <div class="cit-rec-o">' +
            `${BOXY}` +
            " Default &nbsp; " +
            `${BOXY}` +
            ' Forfeiture</div>\n          <div class="cit-rec-o">' +
            `${BOXY}` +
            ' Not Guilty &nbsp; $ ____________</div>\n          <div class="cit-rec-f ' +
            'last">Comments:</div>\n        </div>\n      </div></div>'
        : "",
    ) +
    "\n    " +
    "".concat(
      copy.instructions
        ? '<div class="cit-inst">\n      <div class="cit-inst-h">INSTRUCTIONS &ndash' +
            "; READ CAREFULLY</div>\n      " +
            `${CIT_INSTRUCTIONS}` +
            '\n      <div class="cit-inst-c">\n        <div>' +
            `${esc(COURT_CONTACT.name)}` +
            "<br>" +
            `${esc(COURT_CONTACT.addr)}` +
            "<br>" +
            `${esc(COURT_CONTACT.city)}` +
            "</div>\n        <div>" +
            `${esc(COURT_CONTACT.phone)}` +
            "<br>" +
            `${esc(COURT_CONTACT.fax)}` +
            "<br>" +
            `${esc(COURT_CONTACT.email)}` +
            "</div>\n      </div></div>"
        : "",
    ) +
    "\n    </section>"
  );
}
