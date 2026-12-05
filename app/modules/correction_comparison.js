/* Correction carry-forward: whether a correction leaves an item's value, or a charge's court date, exactly as the
   document it corrects issued it. Readiness, citation checks and editor input all apply this one rule, so a retained
   past date is accepted or refused the same way everywhere. The source document is looked up when called, so a
   restored or reloaded workspace is always read as it now is. */
import { correctionSource } from "./writer_queries.js";
import { stableJSON } from "./record_values.js";

export const unchangedCorrectionValue = (d, id, key) => {
  const src = correctionSource(d),
    old = src && src.items.find((i) => i.id === id),
    it = d && d.items.find((i) => i.id === id);
  return !!old && !!it && stableJSON(old[key]) === stableJSON(it[key]);
};

export const unchangedCourtDate = (d, id) => {
  const src = correctionSource(d);
  return !!src && !!src.cits && !!src.cits[id] && src.cits[id].courtDate === ((d.cits || {})[id] || {}).courtDate;
};
