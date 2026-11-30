// @ts-check
import { nowISO } from "./calendar.js";
import { kase } from "./writer_queries.js";
import { workspaceState } from "./workspace_state.js";
// Held saves retry current records, preserving failed and newly queued work.

/** The services held shared saves use, supplied lazily by core.
 * @typedef {{IDB_OK:boolean,idbGet:(key:string,ok:boolean)=>Promise<unknown>,idbSet:(key:string,value:unknown)=>Promise<boolean>,
 * loadCaseFile:(text:string,isSaved?:boolean)=>{id:string}|null,mergeSharedFile:(cid:string,name:string)=>Promise<unknown>,
 * caseFile:(cid:string)=>unknown,writeToFolder:(name:string,body:string)=>Promise<{ok:boolean,file?:unknown}>,
 * rememberSaved:(k:Partial<import("./state.js").CaseRecord>,file:unknown)=>void,writeSummary:(cid:string,file:unknown)=>Promise<unknown>,
 * saveDrafts:()=>Promise<unknown>|unknown,toast:(message:string)=>void,render:()=>void}} PendingCaseSaveServices */
/** @param {PendingCaseSaveServices} services */
export function createPendingCaseSaves(services) {
  /** @param {string} name @param {string} body @param {string} [cid] */
  async function queuePending(name, body, cid) {
    workspaceState.PENDING = workspaceState.PENDING.filter((p) => p.name !== name);
    workspaceState.PENDING.push({ name: name, body: body, cid: cid || "", at: nowISO() });
    const kept = await services.idbSet("pending", workspaceState.PENDING);
    if (!kept) services.toast("This machine would not store the held file — keep the program open until the folder is back");
    return kept;
  }

  async function restorePending() {
    const p = await services.idbGet("pending", services.IDB_OK);
    if (Array.isArray(p) && p.length) {
      workspaceState.PENDING = p;
      services.render();
    }
  }

  async function flushPending() {
    if (!workspaceState.CASEDIR || workspaceState.NEEDGRANT || !workspaceState.PENDING.length) return 0;
    const still = [];
    let done = 0;
    const batch = workspaceState.PENDING.slice();
    for (let n = 0; n < batch.length; n++) {
      const p = batch[n];
      if (!p.cid || !workspaceState.CASES.some((k) => k.id === p.cid)) {
        const loaded = services.loadCaseFile(p.body, false);
        if (!loaded) {
          still.push(p);
          continue;
        }
        p.cid = loaded.id;
      }
      // write the case as it stands now, not the body that failed earlier
      let body = p.body;
      if (p.cid && workspaceState.CASES.some((k) => k.id === p.cid)) {
        try {
          await services.mergeSharedFile(p.cid, p.name);
        } catch {
          still.push(p);
          continue;
        }
        try {
          body = JSON.stringify(services.caseFile(p.cid), null, 2);
        } catch {
          body = p.body;
        }
      }
      const r = await services.writeToFolder(p.name, body);
      if (r.ok) {
        done++;
        if (p.cid && workspaceState.CASES.some((k) => k.id === p.cid)) {
          services.rememberSaved(kase(p.cid), r.file || JSON.parse(body));
          await services.writeSummary(p.cid, r.file || JSON.parse(body));
        }
      } else still.push(p);
    }
    workspaceState.PENDING = still.concat(workspaceState.PENDING.filter((p) => batch.indexOf(p) < 0));
    await services.idbSet("pending", workspaceState.PENDING);
    await services.saveDrafts();
    if (done) {
      services.toast(done + " held case file" + (done === 1 ? "" : "s") + " written to the share");
      services.render();
    }
    return done;
  }
  return { queuePending, restorePending, flushPending };
}
