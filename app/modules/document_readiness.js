import { citationOnlyFault } from "./citation_disposition.js";
import { beforeMailingRows, readinessContext, readinessRows, baseReadinessRules } from "./document_readiness_rules.js";
import {
  baseTargetRules,
  recipientReadiness,
  complianceReadinessRules,
  citationReadinessRules,
  missingCitationTargets,
  courtDateTargets,
  depositTargets,
  badgeTargets,
  agentTargets,
  inspectionReadiness,
} from "./document_readiness_targets.js";

export function createDocumentReadiness(services) {
  function importStatusChecks(d) {
    const rule = d.importRule;
    if (!rule || rule.kind !== "initial" || !d.draft || d.correction) return [];
    const cited = d.items.some((i) => i.cite && !i.withdrawn);
    if (rule.cite && !cited)
      return [
        {
          ok: false,
          t: "The Accela status is Citation, but no item is marked for citation. Mark the items to cite, or correct the status in Accela and import this inspection again.",
        },
      ];
    if (!rule.cite && rule.doc === "notice" && cited)
      return [
        {
          ok: false,
          t: "The Accela status is Official Notice, so no item can be cited. Remove the citation marks, or correct the status in Accela and import this inspection again.",
        },
      ];
    return [{ ok: true, t: "Matches the Accela status: " + rule.status }];
  }

  function checks(d) {
    if (!d || !Array.isArray(d.items)) return [{ ok: false, t: "Open a document first" }];
    services.initialCitations.prepare(d);
    const context = readinessContext(d, services);
    const { special, noDates, comp } = context;
    const base = readinessRows(baseReadinessRules, context);
    baseTargetRules.map((rule) => rule(context)).forEach((targets, ix) => (base[ix].targets = targets));
    base.push(recipientReadiness(context));
    const forComp = readinessRows(complianceReadinessRules, context);
    const forCit = readinessRows(citationReadinessRules, context);
    forCit[1].targets = missingCitationTargets(context);
    forCit[2].targets = courtDateTargets(context);
    forCit[3].targets = depositTargets(context);
    forCit[4].targets = badgeTargets(context);
    forCit[5].targets = agentTargets(context);
    const forInsp = inspectionReadiness(context);
    return (special ? base.filter((c, n) => [0, 1, 3, base.length - 1].includes(n)) : noDates ? base.filter((c) => !/due date/i.test(c.t)) : base)
      .concat(beforeMailingRows(context))
      .concat(comp ? forComp : [])
      .concat(d.type === "citation" ? forCit : [])
      .concat(forInsp)
      .concat(services.snow.checks(d))
      .concat(services.initialCitations.checks(d))
      .concat(importStatusChecks(d))
      .concat(citationOnlyFault(d) ? [{ ok: false, t: citationOnlyFault(d) }] : [])
      .concat(services.newDocuments.specialChecks(d))
      .concat(services.authoringChecks(d))
      .concat(d.correction ? services.correctionChecks(d) : services.lifecycleChecks(d))
      .map((c) => services.attachCheckTargets(d, c));
  }

  return { checks };
}
