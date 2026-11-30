// @ts-check
/* Workspace records, connections and save status. Core retains initialization order.
   Accessors resolve the current backing value on every read/write; construction reads nothing. */
import { WriterState } from "./state.js";

/** Accessors over the shared store; frozen so no new keys appear, while each setter still writes the store.
 * @type {Pick<import("./state.js").WriterStore, "CASES" | "DOCS" | "REINSP" | "EVENTS" | "PENDING" | "DIRTY" | "CASEDIR" | "DIRNAME" | "NEEDGRANT" | "LASTINDEX" | "LASTWRITE" | "WORKFLOW_PREFS" | "SAVE_CHECKPOINTS" | "PREFLIGHT_CONFLICT" | "PREFLIGHT_NOTICE" | "PREFLIGHT_SEQ" | "seq" | "IDBCONN" | "TIMELINE_CASE" | "TIMELINE_FILTER" | "ARTIFACT_IDENTITY" | "ARTIFACT_LOCATIONS" | "ARTIFACT_SEQ" | "ARTIFACT_VERIFY" | "OUTBOX_FILES">} */
export const workspaceState = Object.freeze({
  get CASES() {
    return WriterState.CASES;
  },
  /** @param {import("./state.js").WriterStore["CASES"]} value */
  set CASES(value) {
    WriterState.CASES = value;
  },
  get DOCS() {
    return WriterState.DOCS;
  },
  /** @param {import("./state.js").WriterStore["DOCS"]} value */
  set DOCS(value) {
    WriterState.DOCS = value;
  },
  get REINSP() {
    return WriterState.REINSP;
  },
  /** @param {import("./state.js").WriterStore["REINSP"]} value */
  set REINSP(value) {
    WriterState.REINSP = value;
  },
  get EVENTS() {
    return WriterState.EVENTS;
  },
  /** @param {import("./state.js").WriterStore["EVENTS"]} value */
  set EVENTS(value) {
    WriterState.EVENTS = value;
  },
  get PENDING() {
    return WriterState.PENDING;
  },
  /** @param {import("./state.js").WriterStore["PENDING"]} value */
  set PENDING(value) {
    WriterState.PENDING = value;
  },
  get DIRTY() {
    return WriterState.DIRTY;
  },
  /** @param {import("./state.js").WriterStore["DIRTY"]} value */
  set DIRTY(value) {
    WriterState.DIRTY = value;
  },
  get CASEDIR() {
    return WriterState.CASEDIR;
  },
  /** @param {import("./state.js").WriterStore["CASEDIR"]} value */
  set CASEDIR(value) {
    WriterState.CASEDIR = value;
  },
  get DIRNAME() {
    return WriterState.DIRNAME;
  },
  /** @param {import("./state.js").WriterStore["DIRNAME"]} value */
  set DIRNAME(value) {
    WriterState.DIRNAME = value;
  },
  get NEEDGRANT() {
    return WriterState.NEEDGRANT;
  },
  /** @param {import("./state.js").WriterStore["NEEDGRANT"]} value */
  set NEEDGRANT(value) {
    WriterState.NEEDGRANT = value;
  },
  get LASTINDEX() {
    return WriterState.LASTINDEX;
  },
  /** @param {import("./state.js").WriterStore["LASTINDEX"]} value */
  set LASTINDEX(value) {
    WriterState.LASTINDEX = value;
  },
  get LASTWRITE() {
    return WriterState.LASTWRITE;
  },
  /** @param {import("./state.js").WriterStore["LASTWRITE"]} value */
  set LASTWRITE(value) {
    WriterState.LASTWRITE = value;
  },
  get WORKFLOW_PREFS() {
    return WriterState.WORKFLOW_PREFS;
  },
  /** @param {import("./state.js").WriterStore["WORKFLOW_PREFS"]} value */
  set WORKFLOW_PREFS(value) {
    WriterState.WORKFLOW_PREFS = value;
  },
  get SAVE_CHECKPOINTS() {
    return WriterState.SAVE_CHECKPOINTS;
  },
  /** @param {import("./state.js").WriterStore["SAVE_CHECKPOINTS"]} value */
  set SAVE_CHECKPOINTS(value) {
    WriterState.SAVE_CHECKPOINTS = value;
  },
  get PREFLIGHT_CONFLICT() {
    return WriterState.PREFLIGHT_CONFLICT;
  },
  /** @param {import("./state.js").WriterStore["PREFLIGHT_CONFLICT"]} value */
  set PREFLIGHT_CONFLICT(value) {
    WriterState.PREFLIGHT_CONFLICT = value;
  },
  get PREFLIGHT_NOTICE() {
    return WriterState.PREFLIGHT_NOTICE;
  },
  /** @param {import("./state.js").WriterStore["PREFLIGHT_NOTICE"]} value */
  set PREFLIGHT_NOTICE(value) {
    WriterState.PREFLIGHT_NOTICE = value;
  },
  get PREFLIGHT_SEQ() {
    return WriterState.PREFLIGHT_SEQ;
  },
  /** @param {import("./state.js").WriterStore["PREFLIGHT_SEQ"]} value */
  set PREFLIGHT_SEQ(value) {
    WriterState.PREFLIGHT_SEQ = value;
  },
  get seq() {
    return WriterState.seq;
  },
  /** @param {import("./state.js").WriterStore["seq"]} value */
  set seq(value) {
    WriterState.seq = value;
  },
  get IDBCONN() {
    return WriterState.IDBCONN;
  },
  /** @param {import("./state.js").WriterStore["IDBCONN"]} value */
  set IDBCONN(value) {
    WriterState.IDBCONN = value;
  },
  get TIMELINE_CASE() {
    return WriterState.TIMELINE_CASE;
  },
  /** @param {import("./state.js").WriterStore["TIMELINE_CASE"]} value */
  set TIMELINE_CASE(value) {
    WriterState.TIMELINE_CASE = value;
  },
  get TIMELINE_FILTER() {
    return WriterState.TIMELINE_FILTER;
  },
  /** @param {import("./state.js").WriterStore["TIMELINE_FILTER"]} value */
  set TIMELINE_FILTER(value) {
    WriterState.TIMELINE_FILTER = value;
  },
  get ARTIFACT_IDENTITY() {
    return WriterState.ARTIFACT_IDENTITY;
  },
  /** @param {import("./state.js").WriterStore["ARTIFACT_IDENTITY"]} value */
  set ARTIFACT_IDENTITY(value) {
    WriterState.ARTIFACT_IDENTITY = value;
  },
  get ARTIFACT_LOCATIONS() {
    return WriterState.ARTIFACT_LOCATIONS;
  },
  /** @param {import("./state.js").WriterStore["ARTIFACT_LOCATIONS"]} value */
  set ARTIFACT_LOCATIONS(value) {
    WriterState.ARTIFACT_LOCATIONS = value;
  },
  get ARTIFACT_SEQ() {
    return WriterState.ARTIFACT_SEQ;
  },
  /** @param {import("./state.js").WriterStore["ARTIFACT_SEQ"]} value */
  set ARTIFACT_SEQ(value) {
    WriterState.ARTIFACT_SEQ = value;
  },
  get ARTIFACT_VERIFY() {
    return WriterState.ARTIFACT_VERIFY;
  },
  /** @param {import("./state.js").WriterStore["ARTIFACT_VERIFY"]} value */
  set ARTIFACT_VERIFY(value) {
    WriterState.ARTIFACT_VERIFY = value;
  },
  get OUTBOX_FILES() {
    return WriterState.OUTBOX_FILES;
  },
  /** @param {import("./state.js").WriterStore["OUTBOX_FILES"]} value */
  set OUTBOX_FILES(value) {
    WriterState.OUTBOX_FILES = value;
  },
});
