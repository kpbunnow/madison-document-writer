/* Declarations for the shared mutable stores in state.js. Checked modules read them through workspace_state,
   editor_state and startup_state. Records stay open: the helper and the integrity verifier, not these
   declarations, validate case and document content. Core initializes every field in its original order. */
import type { CaseEvent, CaseIdentity, DocumentRecord, VisitResult } from "./contracts.js";

/** A case as the workspace holds it. */
export type CaseRecord = CaseIdentity & {
  inspectorId?: string;
  caseType?: string;
  parcel?: string;
  date?: string;
  time?: string;
};

/** An inspection visit (reinspection worksheet or recorded visit). */
export type VisitRecord = {
  id: string;
  caseId: string;
  sourceDocId?: string;
  draft?: boolean;
  docId?: string | null;
  date?: string;
  time?: string;
  inspectorId?: string;
  results: Record<string, VisitResult>;
  [key: string]: unknown;
};

/** A shared save waiting for the folder. */
export type PendingSave = { cid: string; name: string; body: string; at?: string; [key: string]: unknown };

/** The editor's current view: which screen, document, visit, modal and picker are showing. */
export type EditorView = {
  screen: string;
  docId: string | null | undefined;
  reinspId: string | null;
  modal: string | null;
  acc: unknown;
  folder: unknown;
  [key: string]: unknown;
};

/** Unsaved form entries and record forms keyed by document and modal. */
export type WorkBuffer = { entry: Record<string, unknown>; acc: unknown; recordForms: Record<string, unknown> };

/** The device-save status shown in the Writer. */
export type LocalSaveStatus = { ok: boolean; at: string; saving: boolean };

/** The Writer's shared mutable store. */
export interface WriterStore {
  CASES: CaseRecord[];
  DOCS: DocumentRecord[];
  REINSP: VisitRecord[];
  EVENTS: Record<string, CaseEvent[]>;
  PENDING: PendingSave[];
  DIRTY: boolean;
  CASEDIR: { helper?: unknown; [key: string]: unknown } | null;
  DIRNAME: string;
  NEEDGRANT: boolean;
  LASTINDEX: unknown;
  LASTWRITE: unknown;
  WORKFLOW_PREFS: Record<string, unknown>;
  SAVE_CHECKPOINTS: Record<string, unknown>;
  PREFLIGHT_CONFLICT: { cid?: string; [key: string]: unknown } | null;
  PREFLIGHT_NOTICE: string;
  PREFLIGHT_SEQ: number;
  seq: number;
  IDBCONN: IDBDatabase | null;
  TIMELINE_CASE: string;
  TIMELINE_FILTER: string;
  ARTIFACT_IDENTITY: Record<string, unknown>;
  ARTIFACT_LOCATIONS: Record<string, unknown>;
  ARTIFACT_SEQ: number;
  ARTIFACT_VERIFY: Record<string, unknown>;
  OUTBOX_FILES: unknown[];
  state: EditorView;
  WORK: WorkBuffer;
  LOCAL_SAVE: LocalSaveStatus;
  draftTimer: ReturnType<typeof setTimeout> | null;
  RECORD_ATTEMPTS: Record<string, unknown>;
  AMENDMENT_BUSY: boolean | string;
  FILING_ACTIVE: number;
  undoFn: (() => void) | null;
  WORK_PATCH: unknown;
  LOCAL_CHANGED: number;
  LOCAL_SAVE_CHAIN: Promise<unknown>;
  dragging: unknown;
  groupOld: unknown;
  RESOLUTION_BUSY: boolean;
  SAFETY_HEALTH: unknown;
  SAFETY_LOCK: unknown;
  STARTUP_STATUS: string;
  STARTUP_ERROR: string;
  WRITER_READY: boolean;
  WRITER_ACCESS: boolean;
  WRITER_CHANNEL: BroadcastChannel | null;
  releaseWriterReady: (() => void) | null;
  releaseWorkspaceLock: (() => void) | null;
  WORKSPACE_RESTORED: boolean;
  HELPER: Record<string, unknown> | null;
  HANDOFF_SEQ: number;
  RETURN_ACK: string;
  REPORT_RETURN: boolean;
  [key: string]: unknown;
}

export declare const WriterState: WriterStore;
export declare const ReportsState: Record<string, unknown>;
