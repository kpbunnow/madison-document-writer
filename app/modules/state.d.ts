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

/** A review event retained after catalog cache validation. */
export type CatalogReview = {
  id: string;
  key: string;
  at: string;
  reviewer: string;
  wording: string;
  source: string;
  version: number;
  status: "approved" | "retired";
  ordinances: string[];
  replaces?: string;
};

/** Recovery presentation and retained helper results; the recovery validator owns their content. */
export type RecoveryView = {
  at: string;
  error: string;
  list: Record<string, unknown>[];
  selected: Record<string, unknown> | null;
  shared: unknown;
  loading: boolean;
  selectedRow?: Record<string, unknown> | null;
  [key: string]: unknown;
};

/** The legacy browser folder write interface; the helper folder uses its own guarded routes. */
export type WritableCaseDirectory = {
  helper?: false;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<{ createWritable(): Promise<{ write(body: string): Promise<void>; close(): Promise<void> }> }>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<WritableCaseDirectory>;
  [key: string]: unknown;
};

/** The Writer's shared mutable store. */
export interface WriterStore {
  CASES: CaseRecord[];
  DOCS: DocumentRecord[];
  REINSP: VisitRecord[];
  EVENTS: Record<string, CaseEvent[]>;
  PENDING: PendingSave[];
  DIRTY: boolean;
  CASEDIR: { helper: true; [key: string]: unknown } | WritableCaseDirectory | null;
  DIRNAME: string;
  NEEDGRANT: boolean;
  LASTINDEX: unknown;
  LASTWRITE: unknown;
  WORKFLOW_PREFS: Record<string, unknown>;
  SAVE_CHECKPOINTS: Record<string, { case: CaseIdentity; events?: string[] }>;
  PREFLIGHT_CONFLICT: { cid?: string; [key: string]: unknown } | null;
  PREFLIGHT_NOTICE: string;
  PREFLIGHT_SEQ: number;
  seq: number;
  IDBCONN: Promise<IDBDatabase> | null;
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
  ACC_SELECTION_SERIAL: number;
  LOOKUP_BUSY: boolean;
  LOOKUP_CONTROLLER: AbortController | null;
  LOOKUP_ERROR: string;
  LOOKUP_SERIAL: number;
  RECOVERY: RecoveryView;
  RECOVERY_BUSY: boolean;
  RECOVERY_NEXT: Record<string, unknown>[] | null;
  RECOVERY_SELECT_SEQ: number;
  RECOVERY_SIGNATURES: Record<string, string>;
  RECOVERY_TIMER: ReturnType<typeof setTimeout> | null;
  CATALOG_AT: string;
  CATALOG_ERROR: string;
  CATALOG_EVENTS: CatalogReview[];
  CATALOG_FORMS: Record<string, unknown>;
  CATALOG_FROM_CACHE: boolean;
  CATALOG_VERIFIED: boolean;
  [key: string]: unknown;
}

export declare const WriterState: WriterStore;
export declare const ReportsState: Record<string, unknown>;
