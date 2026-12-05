import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { standardMailingAddress, standardStreetAddress, standardCityStateZip, addressProblem } from "./address_format.js";
import { ccList, emailList } from "./mailing_rules.js";
import { doc, docCase, kase } from "./writer_queries.js";

const emptyContact = (c) => !String(c.name || "").trim() && !String(c.addr || "").trim() && !String(c.city || "").trim();
const blankViolatorFault = (ix) => ({
  message: "Violator: enter the name and mailing address, or change the type to Copy.",
  scope: "copy",
  index: ix,
  field: "name",
  selector: '[data-cc="' + ix + '|name"]',
});

/* A blank Violator row is dropped when the Recipients dialog is closed, as a blank ordinary copy is ignored; the
   readiness check (normalize false) still reports one that is left in a saved draft. */
/* A blank contact is skipped unless it is the Violator, which is reported or, when normalizing, set aside as blank. */
function blankCopyFault(c, ix, blank, normalize) {
  if (c.kind !== "Violator") return null;
  if (!normalize) return blankViolatorFault(ix);
  blank.push(c);
  return null;
}

function copyAddressFault(c, ix, problem) {
  const field = !String(c.name || "").trim() ? "name" : !standardMailingAddress(c.addr) ? "addr" : "city";
  const label = c.kind === "Violator" ? "Violator" : "Copy " + (ix + 1);
  return { message: label + ": " + problem, scope: "copy", index: ix, field, selector: '[data-cc="' + ix + "|" + field + '"]' };
}

/* One copy recipient's fault, or null after recording an accepted or normalized address. */
function copyContactFault(services, c, ix, normalized, blank, normalize) {
  if (!c) return null; // Retained null slots carry no contact; later selectors keep their original indices.
  if (emptyContact(c)) return blankCopyFault(c, ix, blank, normalize);
  if (services.addressParser.accepted(c.addressParsed, [c.addr || "", c.city || ""]) && String(c.name || "").trim()) return null;
  const problem = addressProblem(c.name, c.addr, c.city, true);
  if (problem) return copyAddressFault(c, ix, problem);
  normalized.push([c, String(c.name).trim(), standardMailingAddress(c.addr), standardCityStateZip(c.city)]);
  return null;
}

function validateCopyAddresses(services, k, normalized, blank, normalize) {
  for (let ix = 0; ix < ccList(k).length; ix++) {
    const fault = copyContactFault(services, ccList(k)[ix], ix, normalized, blank, normalize);
    if (fault) return fault;
  }
  return null;
}

function validateAgentAddress(a, requireAgent, entered, acceptedAgent) {
  if ((requireAgent || entered) && !acceptedAgent) {
    const problem = addressProblem(a.name, a.addr, a.city);
    if (problem) {
      const field = !String(a.name || "").trim() ? "name" : !standardStreetAddress(a.addr) ? "addr" : "city";
      return { message: "Registered agent: " + problem, scope: "agent", index: 0, field, selector: '[data-agent="' + field + '"]' };
    }
  }
  return null;
}

function normalizeRecipientAddresses(k, a, normalized, blank, entered, acceptedAgent) {
  if (blank.length) k.ccList = ccList(k).filter((c) => !blank.includes(c));
  normalized.forEach(([c, name, addr, city]) => {
    c.name = name;
    c.addr = addr;
    c.city = city;
  });
  if (entered && !acceptedAgent) {
    a.addr = standardStreetAddress(a.addr);
    a.city = standardCityStateZip(a.city);
    a.name = String(a.name).trim();
    k.agent = a;
  }
}

export function createRecipientWorkflow(services) {
  function validateAndStandardizeAddresses(k, requireAgent = false, normalize = true) {
    const parsedFault = services.addressParser.fault(k);
    if (parsedFault) return parsedFault;
    const normalized = [],
      blank = [];
    const copyFault = validateCopyAddresses(services, k, normalized, blank, normalize);
    if (copyFault) return copyFault;
    const a = k.agent || {},
      entered = [a.name, a.addr, a.city].some((v) => String(v || "").trim());
    const acceptedAgent = services.addressParser.accepted(a.addressParsed, [a.addr || "", a.city || ""]) && String(a.name || "").trim();
    const agentFault = validateAgentAddress(a, requireAgent, entered, acceptedAgent);
    if (agentFault) return agentFault;
    if (normalize) normalizeRecipientAddresses(k, a, normalized, blank, entered, acceptedAgent);
    return null;
  }

  function recipientPreview(c, allowPoBox = true) {
    if (services.addressParser.accepted(c.addressParsed, [c.addr || "", c.city || ""]))
      return "Accepted mailing lines: " + [c.addr, c.city].join(" · ");
    const street = allowPoBox ? standardMailingAddress(c.addr) : standardStreetAddress(c.addr),
      city = standardCityStateZip(c.city);
    return street && city ? "Printed as: " + street + " · " + city : "";
  }

  function addCC(cid) {
    const current = doc(editor.state.docId),
      k = current && current.caseId === cid && current.correction ? docCase(current) : kase(cid);
    k.ccList = ccList(k).concat([{ name: "", addr: "", city: "" }]);
    workspace.DIRTY = true;
    services.render();
  }

  function removeCC(cid, ix) {
    const current = doc(editor.state.docId),
      k = current && current.caseId === cid && current.correction ? docCase(current) : kase(cid);
    k.ccList = ccList(k).filter((_, n) => n !== ix);
    workspace.DIRTY = true;
    services.render();
  }

  function addEmail(cid) {
    const current = doc(editor.state.docId),
      k = current && current.caseId === cid && current.correction ? docCase(current) : kase(cid);
    k.emails = emailList(k).concat([{ addr: "", kind: "Property Owner" }]);
    workspace.DIRTY = true;
    services.render();
  }

  function removeEmail(cid, ix) {
    const current = doc(editor.state.docId),
      k = current && current.caseId === cid && current.correction ? docCase(current) : kase(cid);
    k.emails = emailList(k).filter((_, n) => n !== ix);
    workspace.DIRTY = true;
    services.render();
  }
  return { validateAndStandardizeAddresses, recipientPreview, addCC, removeCC, addEmail, removeEmail };
}
