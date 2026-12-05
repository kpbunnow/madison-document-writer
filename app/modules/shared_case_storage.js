// @ts-check
/** @typedef {import("./contracts.js").CaseStoreAcknowledgment} Acknowledgment */
/** @typedef {import("./contracts.js").CaseFile} CaseFile */
/** @typedef {import("./contracts.js").SavedCaseFile} SavedCaseFile */
/** Route-specific read contracts; the verified transport and helper retain runtime validation authority.
 * @typedef {((url:`/cases/open?name=${string}`)=>Promise<Acknowledgment & {file: SavedCaseFile & {schema:number}}>) &
 * ((url:"/cases/list")=>Promise<{files:{name:string,size:number,mod:number}[]}>) &
 * ((url:string,body?:unknown)=>Promise<unknown>)} StorageHelperJSON */
/** @typedef {{CASEDIR_EXPECT:string,helperJSON:StorageHelperJSON,COMMITTED:Map<string,Acknowledgment>,
 * recordIntegrity:{status:(value:unknown)=>{valid?:boolean},verify:(file:unknown,integrity?:unknown)=>Promise<unknown>},
 * mergeCaseEvents:(current:Record<string,unknown>,file:SavedCaseFile)=>unknown,project:()=>unknown}} SharedStorageServices */
/** @typedef {{name:string,kind:"directory",helper:true,queryPermission:()=>Promise<PermissionState>,requestPermission:()=>Promise<PermissionState>,
 * getFileHandle:(name:string)=>Promise<{kind:"file",name:string,getFile:()=>Promise<{size:number,lastModified:number,text:()=>Promise<string>}>}>,
 * entries:()=>AsyncGenerator<[string,{kind:"file",getFile:()=>Promise<{size:number,lastModified:number}>}],void,unknown>}} HelperCaseFolder */
/** @param {unknown} value @param {string} key @returns {unknown} */
function storageThrownField(value, key) {
  if (value === null || value === undefined) throw new TypeError("Cannot read properties of " + String(value) + " (reading '" + key + "')");
  return Reflect.get(Object(value), key);
}
import { SUMMARY_DIR } from "../assets/shared.js";
import { summaryName } from "./case_file_rules.js";
import { nowISO } from "./calendar.js";
import { workspaceState } from "./workspace_state.js";
import { saveCaseStore, applyCommittedCase } from "./case_store_port.js";
// Folder/helper write access; validation, revision and projection authority remain supplied.

/** @param {string} name @param {unknown} err */
function recordFolderWriteFailure(name, err) {
  const n = (err && storageThrownField(err, "name")) || "";
  const why =
    n === "NotAllowedError" || n === "SecurityError"
      ? "permission"
      : (err && storageThrownField(err, "message")) || n || "the folder refused the write";
  workspaceState.LASTWRITE = { name: name, ok: false, why: (n ? n + ": " : "") + why, at: nowISO() };
  if (why === "permission") {
    workspaceState.NEEDGRANT = true;
    return { ok: false, why: "permission", needGrant: true };
  }
  return { ok: false, why: why };
}

// The case folder as served by the local helper: reads go through /cases/open and /cases/list at each call.
/** @param {SharedStorageServices} services @returns {HelperCaseFolder} */
function helperCaseFolder(services) {
  return {
    name: services.CASEDIR_EXPECT,
    kind: "directory",
    helper: true,
    queryPermission: async () => "granted",
    requestPermission: async () => "granted",
    /** @param {string} name */
    async getFileHandle(name) {
      return {
        kind: "file",
        name,
        async getFile() {
          const result = await services.helperJSON(`/cases/open?name=${encodeURIComponent(name)}`);
          if (Number(result.file.schema) >= 5) await services.recordIntegrity.verify(result.file, result.integrity);
          services.COMMITTED.set(summaryName(result.file.case), result);
          const body = JSON.stringify(result.file);
          return { size: body.length, lastModified: Date.now(), text: async () => body };
        },
      };
    },
    async *entries() {
      const result = await services.helperJSON("/cases/list");
      for (const f of result.files) yield [f.name, { kind: "file", getFile: async () => ({ size: f.size, lastModified: f.mod }) }];
    },
  };
}

/** @param {SharedStorageServices} services */
export function createSharedCaseStorage(services) {
  function helperFolder() {
    return helperCaseFolder(services);
  }

  /** @param {string} name @param {string} body */
  async function writeToFolder(name, body) {
    if (services.recordIntegrity.status(JSON.parse(body).case).valid === false)
      return { ok: false, why: "This record was changed outside the program. Read-only." };
    if (workspaceState.CASEDIR && workspaceState.CASEDIR.helper) {
      try {
        const file = JSON.parse(body),
          base = services.COMMITTED.get(summaryName(file.case));
        const local = workspaceState.CASES.find((k) => k.number === file.case.number),
          checkpoint = local && (Object.hasOwn(workspaceState.SAVE_CHECKPOINTS, local.id) ? workspaceState.SAVE_CHECKPOINTS[local.id] : undefined);
        const result = await saveCaseStore(services.helperJSON, name, file, base, checkpoint, undefined, services);
        if (Number(result.file.schema) >= 5) await services.recordIntegrity.verify(result.file, result.integrity);
        services.COMMITTED.set(summaryName(result.file.case), result);
        applyCommittedCase(services, workspaceState.CASES, file, result);
        workspaceState.LASTWRITE = { name: result.name, ok: true, why: "", at: nowISO(), bytes: body.length };
        return { ok: true, file: result.file, name: result.name };
      } catch (error) {
        workspaceState.LASTWRITE = { name: name, ok: false, why: storageThrownField(error, "message"), at: nowISO() };
        return { ok: false, why: storageThrownField(error, "message") };
      }
    }
    if (JSON.parse(body).schema >= 5) {
      const why = "Schema 5 requires the local helper to maintain the integrity chain.";
      workspaceState.LASTWRITE = { name, ok: false, why, at: nowISO() };
      return { ok: false, why };
    }
    if (!workspaceState.CASEDIR) return { ok: false, why: "no folder linked" };
    if (workspaceState.NEEDGRANT) return { ok: false, why: "permission", needGrant: true };
    try {
      const fh = await workspaceState.CASEDIR.getFileHandle(name, { create: true });
      const ws = await fh.createWritable();
      await ws.write(body);
      await ws.close();
      workspaceState.LASTWRITE = { name: name, ok: true, why: "", at: nowISO(), bytes: body.length };
      return { ok: true };
    } catch (err) {
      return recordFolderWriteFailure(name, err);
    }
  }

  /** @param {string} name @param {string} body */
  async function writeIndexFile(name, body) {
    if (workspaceState.CASEDIR && workspaceState.CASEDIR.helper) {
      const committed = services.COMMITTED.get(name);
      if (!committed) return { ok: false, why: "The case has not been read or saved yet" };
      try {
        await services.helperJSON("/cases/summary", { name: committed.name, revision: committed.revision, summary: JSON.parse(body) });
        return { ok: true };
      } catch (error) {
        return { ok: false, why: storageThrownField(error, "message") };
      }
    }
    if (JSON.parse(body).schema >= 5) {
      const why = "Schema 5 requires the local helper to maintain the integrity chain.";
      workspaceState.LASTWRITE = { name, ok: false, why, at: nowISO() };
      return { ok: false, why };
    }
    if (!workspaceState.CASEDIR) return { ok: false, why: "no folder linked" };
    if (workspaceState.NEEDGRANT) return { ok: false, why: "permission" };
    try {
      const dir = await workspaceState.CASEDIR.getDirectoryHandle(SUMMARY_DIR, { create: true });
      const fh = await dir.getFileHandle(name, { create: true });
      const ws = await fh.createWritable();
      await ws.write(body);
      await ws.close();
      return { ok: true };
    } catch (err) {
      return { ok: false, why: (err && (storageThrownField(err, "message") || storageThrownField(err, "name"))) || "the folder refused the write" };
    }
  }
  return { helperFolder, writeToFolder, writeIndexFile };
}
