// @ts-check
/* Editor view pointer, work buffer and local interaction state. Core retains initialization order. */
import { WriterState } from "./state.js";

/** Accessors over the shared store; frozen so no new keys appear, while each setter still writes the store.
 * @type {Pick<import("./state.js").WriterStore, "state" | "WORK" | "LOCAL_SAVE" | "draftTimer" | "RECORD_ATTEMPTS" | "AMENDMENT_BUSY" | "FILING_ACTIVE" | "undoFn" | "WORK_PATCH" | "LOCAL_CHANGED" | "LOCAL_SAVE_CHAIN" | "dragging" | "groupOld" | "RESOLUTION_BUSY" | "SAFETY_HEALTH" | "SAFETY_LOCK">} */
export const editorState = Object.freeze({
  get state() {
    return WriterState.state;
  },
  /** @param {import("./state.js").WriterStore["state"]} value */
  set state(value) {
    WriterState.state = value;
  },
  get WORK() {
    return WriterState.WORK;
  },
  /** @param {import("./state.js").WriterStore["WORK"]} value */
  set WORK(value) {
    WriterState.WORK = value;
  },
  get LOCAL_SAVE() {
    return WriterState.LOCAL_SAVE;
  },
  /** @param {import("./state.js").WriterStore["LOCAL_SAVE"]} value */
  set LOCAL_SAVE(value) {
    WriterState.LOCAL_SAVE = value;
  },
  get draftTimer() {
    return WriterState.draftTimer;
  },
  /** @param {import("./state.js").WriterStore["draftTimer"]} value */
  set draftTimer(value) {
    WriterState.draftTimer = value;
  },
  get RECORD_ATTEMPTS() {
    return WriterState.RECORD_ATTEMPTS;
  },
  /** @param {import("./state.js").WriterStore["RECORD_ATTEMPTS"]} value */
  set RECORD_ATTEMPTS(value) {
    WriterState.RECORD_ATTEMPTS = value;
  },
  get AMENDMENT_BUSY() {
    return WriterState.AMENDMENT_BUSY;
  },
  /** @param {import("./state.js").WriterStore["AMENDMENT_BUSY"]} value */
  set AMENDMENT_BUSY(value) {
    WriterState.AMENDMENT_BUSY = value;
  },
  get FILING_ACTIVE() {
    return WriterState.FILING_ACTIVE;
  },
  /** @param {import("./state.js").WriterStore["FILING_ACTIVE"]} value */
  set FILING_ACTIVE(value) {
    WriterState.FILING_ACTIVE = value;
  },
  get undoFn() {
    return WriterState.undoFn;
  },
  /** @param {import("./state.js").WriterStore["undoFn"]} value */
  set undoFn(value) {
    WriterState.undoFn = value;
  },
  get WORK_PATCH() {
    return WriterState.WORK_PATCH;
  },
  /** @param {import("./state.js").WriterStore["WORK_PATCH"]} value */
  set WORK_PATCH(value) {
    WriterState.WORK_PATCH = value;
  },
  get LOCAL_CHANGED() {
    return WriterState.LOCAL_CHANGED;
  },
  /** @param {import("./state.js").WriterStore["LOCAL_CHANGED"]} value */
  set LOCAL_CHANGED(value) {
    WriterState.LOCAL_CHANGED = value;
  },
  get LOCAL_SAVE_CHAIN() {
    return WriterState.LOCAL_SAVE_CHAIN;
  },
  /** @param {import("./state.js").WriterStore["LOCAL_SAVE_CHAIN"]} value */
  set LOCAL_SAVE_CHAIN(value) {
    WriterState.LOCAL_SAVE_CHAIN = value;
  },
  get dragging() {
    return WriterState.dragging;
  },
  /** @param {import("./state.js").WriterStore["dragging"]} value */
  set dragging(value) {
    WriterState.dragging = value;
  },
  get groupOld() {
    return WriterState.groupOld;
  },
  /** @param {import("./state.js").WriterStore["groupOld"]} value */
  set groupOld(value) {
    WriterState.groupOld = value;
  },
  get RESOLUTION_BUSY() {
    return WriterState.RESOLUTION_BUSY;
  },
  /** @param {import("./state.js").WriterStore["RESOLUTION_BUSY"]} value */
  set RESOLUTION_BUSY(value) {
    WriterState.RESOLUTION_BUSY = value;
  },
  get SAFETY_HEALTH() {
    return WriterState.SAFETY_HEALTH;
  },
  /** @param {import("./state.js").WriterStore["SAFETY_HEALTH"]} value */
  set SAFETY_HEALTH(value) {
    WriterState.SAFETY_HEALTH = value;
  },
  get SAFETY_LOCK() {
    return WriterState.SAFETY_LOCK;
  },
  /** @param {import("./state.js").WriterStore["SAFETY_LOCK"]} value */
  set SAFETY_LOCK(value) {
    WriterState.SAFETY_LOCK = value;
  },
});
