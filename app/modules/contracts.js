// @ts-check
/** @typedef {{id:string,at:string,by?:string,type:string,payload:{expectedHead?:string[]|null,[key:string]:unknown}}} CaseEvent */
/** @typedef {{id:string,number:string,address?:string,owner?:string,[key:string]:unknown}} CaseIdentity */
/** @typedef {{format:'madison-case-file',schema:4|5,case:CaseIdentity,events:CaseEvent[],inspectors:Record<string,unknown>[]}} CaseFile */
/** @typedef {{name:string,file:CaseFile,baseRevision:string,baseCase:CaseIdentity|null,idempotencyEvent?:string}} CaseStoreRequest */
/** Acknowledgments expose only the facts actually read by the save coordinators. Historical optional fields
 * remain optional; the integrity verifier and helper, not these declarations, validate issued content.
 * @typedef {{case:{number:string,[key:string]:unknown},events:{id:string}[],schema?:number,[key:string]:unknown}} SavedCaseFile */
/** @typedef {{file:SavedCaseFile,name:string,revision:string,integrity?:unknown}} CaseStoreAcknowledgment */
/** @typedef {{ok:true,file:CaseFile,name:string,revision:string,integrity?:unknown}|{ok:false,error:string,missing?:boolean}} CaseStoreResult */
/** Document record facts read by the checked rule modules. Records stay open: the helper and integrity verifier, not
 * these declarations, validate issued content.
 * @typedef {{id?:string,no?:string|number,due?:string,done?:boolean,doneOn?:string,withdrawn?:boolean,cite?:boolean,dueExempt?:string,libraryKey?:string,lib?:{c?:unknown,g?:unknown,o?:unknown}|null,[key:string]:unknown}} DocumentItem */
/** @typedef {{type?:string,[key:string]:unknown}} ImportedInspection */
/** @typedef {{cite?:boolean,[key:string]:unknown}} ImportRule */
/** @typedef {{noticeId?:string,citationId?:string,[key:string]:unknown}} IssuanceGroup */
/** @typedef {{id?:string,type?:string,caseId?:string,caseType?:string,authoringVersion?:number,mailed?:string,inspDate?:string,draft?:boolean,void?:boolean,superseded?:boolean,filedAt?:string,fromReinspId?:string|null,
 * fromDocId?:string|null,correction?:{case?:import("./state.js").CaseRecord,targetId?:string,omitRepairDueDate?:boolean,courtCopies?:unknown[],[key:string]:unknown}|null,frozen?:{case?:import("./state.js").CaseRecord,inspector?:{id?:string,name?:string,[key:string]:unknown},omitRepairDueDate?:boolean,courtCopies?:unknown[],[key:string]:unknown}|null,special?:{mode?:string,releases?:string,[key:string]:unknown}|null,issuedAt?:string,inspectorId?:string,inspTime?:string,pendingIssue?:unknown,depositRequests?:Record<string,unknown>,cits?:Record<string,{num?:string,issued?:string,[key:string]:unknown}>,expectedHead?:unknown,pendingAmendment?:unknown,initialPreview?:unknown,importInspection?:ImportedInspection|null,
 * importRule?:ImportRule|null,issuanceGroup?:IssuanceGroup|null,items?:DocumentItem[],[key:string]:unknown}} DocumentRecord */
/** @typedef {{carried?:boolean,oc?:string,on?:string,due?:string,cite?:boolean,note?:string,[key:string]:unknown}} VisitResult */
/** @param {string} id @param {string} at @param {string} by @param {string} type @param {Record<string,unknown>} payload @returns {CaseEvent} */
export function makeEvent(id, at, by, type, payload) {
  return { id, at, by, type, payload };
}
/** Preserve the existing transport shape; validation remains in the helper.
 * @param {CaseStoreRequest} request @returns {CaseStoreRequest} */
export function caseStoreRequest(request) {
  return request;
}

/** @typedef {{report:string,ci:number,dir:1|-1}} ReportSort */
/** Normalize optional preference sort without changing case/report records.
 * @param {unknown} value @param {string} report @returns {ReportSort|null} */
export function reportSort(value, report) {
  if (!value || typeof value !== "object" || !("report" in value) || !("ci" in value) || !("dir" in value)) return null;
  return value.report === report &&
    typeof value.ci === "number" &&
    Number.isInteger(value.ci) &&
    value.ci >= 0 &&
    (value.dir === 1 || value.dir === -1)
    ? { report, ci: value.ci, dir: value.dir }
    : null;
}

/* Mailing facts on a case (owner, copies, Violator, registered agent and email recipients). Fields are optional
   because saved and imported cases predate several of them; unknown fields are retained untouched. */
/** A parsed owner or Violator mailing address as pricing reads it. @typedef {{accepted?:boolean,acceptedLines?:unknown,ownerKey?:string,[key:string]:unknown}} ParsedOwnerAddress */
/** @typedef {{kind?:string,name?:string,addr?:string,city?:string,addressParsed?:ParsedOwnerAddress|null,agent?:boolean,owner?:boolean,lines?:string[],[key:string]:unknown}} MailingContact */
/** @typedef {{addr?:string,kind?:string,on?:boolean,[key:string]:unknown}} EmailRecipient */
/** @typedef {{owner?:string,ownerAddr?:string[]|string,ccList?:(MailingContact|null)[],emails?:EmailRecipient[],caseType?:string,copyOwner?:boolean,agent?:MailingContact,[key:string]:unknown}} MailingCase */
