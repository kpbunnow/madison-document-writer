/* Declarations for the shared mutable stores in state.js. Checked modules read them through workspace_state,
   editor_state and startup_state. Records stay open: the helper and the integrity verifier, not these
   declarations, validate case and document content. Core initializes every field in its original order. */
import type { CaseEvent, CaseIdentity, DocumentRecord, SavedCaseFile, VisitResult } from "./contracts.js";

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

/** A reinspection walk in progress, captured so a reload or recovery resumes at the same item. */
export type WalkProgress = {
  context?: string | null;
  item?: unknown;
  undo?: unknown;
  skipped?: unknown;
  mode?: unknown;
  stage?: unknown;
  [key: string]: unknown;
};

/** Unsaved form entries and record forms keyed by document and modal. */
export type WorkBuffer = {
  entry: Record<string, unknown>;
  acc: unknown;
  recordForms: Record<string, unknown>;
  walk?: WalkProgress | null;
};

/** A correction or record action awaiting its shared save, keyed by attempt. */
export type RecordAttempt = { cid?: string; [key: string]: unknown };

/** The device copy of unfinished work that draft persistence writes and restores. */
export type DraftBundle = {
  docs: DocumentRecord[];
  reinsp: VisitRecord[];
  cases: CaseRecord[];
  events: Record<string, CaseEvent[]>;
  work: WorkBuffer;
  recordAttempts: Record<string, RecordAttempt>;
  integrityRecords: SavedCaseFile[];
  checkpoints: WriterStore["SAVE_CHECKPOINTS"];
  seq: number;
  at: string;
};

/** One case's unfinished work, or import work, as the helper keeps it for recovery. */
export type RecoveryBundle = {
  integrityRecords?: SavedCaseFile[];
  cases: Partial<CaseRecord>[];
  docs: DocumentRecord[];
  reinsp: VisitRecord[];
  events: Record<string, CaseEvent[]>;
  recordAttempts: Record<string, RecordAttempt>;
  checkpoints: Record<string, WriterStore["SAVE_CHECKPOINTS"][string] | null>;
  seq: number;
  work: WorkBuffer;
};

/** The recovery backup envelope. The helper refuses any other format or version, and one whose identity differs
 * from the location it is written to (draft_backups._checked_backup). */
export type RecoveryBackup = {
  format: "madison-draft-recovery";
  version: 1;
  build: string;
  /** This profile's recovery identity, or null when browser storage is unavailable; the helper then refuses it. */
  workspace: string | null;
  case: string;
  number?: string;
  at: string;
  included: string[];
  bundle: RecoveryBundle;
  pending: PendingSave[];
  /** Set on the copy kept before local work is replaced. */
  preReplacement?: true;
};

/** One backup write: exactly the three fields the helper's /draft-backups/write route accepts. */
export type RecoveryJob = { workspace: string; case: string; backup: RecoveryBackup };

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
  RECORD_ATTEMPTS: Record<string, RecordAttempt>;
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
  RECOVERY_NEXT: RecoveryJob[] | null;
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
