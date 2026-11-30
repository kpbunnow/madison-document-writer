// @ts-check
/* Startup coordination only. Core retains lock, promise and channel initialization order. */
import { WriterState } from "./state.js";

/** Accessors over the shared store; frozen so no new keys appear, while each setter still writes the store.
 * @type {Pick<import("./state.js").WriterStore, "STARTUP_STATUS" | "STARTUP_ERROR" | "WRITER_READY" | "WRITER_ACCESS" | "WRITER_CHANNEL" | "releaseWriterReady" | "releaseWorkspaceLock" | "WORKSPACE_RESTORED" | "HELPER" | "HANDOFF_SEQ" | "RETURN_ACK" | "REPORT_RETURN">} */
export const startupState = Object.freeze({
  get STARTUP_STATUS() {
    return WriterState.STARTUP_STATUS;
  },
  /** @param {import("./state.js").WriterStore["STARTUP_STATUS"]} value */
  set STARTUP_STATUS(value) {
    WriterState.STARTUP_STATUS = value;
  },
  get STARTUP_ERROR() {
    return WriterState.STARTUP_ERROR;
  },
  /** @param {import("./state.js").WriterStore["STARTUP_ERROR"]} value */
  set STARTUP_ERROR(value) {
    WriterState.STARTUP_ERROR = value;
  },
  get WRITER_READY() {
    return WriterState.WRITER_READY;
  },
  /** @param {import("./state.js").WriterStore["WRITER_READY"]} value */
  set WRITER_READY(value) {
    WriterState.WRITER_READY = value;
  },
  get WRITER_ACCESS() {
    return WriterState.WRITER_ACCESS;
  },
  /** @param {import("./state.js").WriterStore["WRITER_ACCESS"]} value */
  set WRITER_ACCESS(value) {
    WriterState.WRITER_ACCESS = value;
  },
  get WRITER_CHANNEL() {
    return WriterState.WRITER_CHANNEL;
  },
  /** @param {import("./state.js").WriterStore["WRITER_CHANNEL"]} value */
  set WRITER_CHANNEL(value) {
    WriterState.WRITER_CHANNEL = value;
  },
  get releaseWriterReady() {
    return WriterState.releaseWriterReady;
  },
  /** @param {import("./state.js").WriterStore["releaseWriterReady"]} value */
  set releaseWriterReady(value) {
    WriterState.releaseWriterReady = value;
  },
  get releaseWorkspaceLock() {
    return WriterState.releaseWorkspaceLock;
  },
  /** @param {import("./state.js").WriterStore["releaseWorkspaceLock"]} value */
  set releaseWorkspaceLock(value) {
    WriterState.releaseWorkspaceLock = value;
  },
  get WORKSPACE_RESTORED() {
    return WriterState.WORKSPACE_RESTORED;
  },
  /** @param {import("./state.js").WriterStore["WORKSPACE_RESTORED"]} value */
  set WORKSPACE_RESTORED(value) {
    WriterState.WORKSPACE_RESTORED = value;
  },
  get HELPER() {
    return WriterState.HELPER;
  },
  /** @param {import("./state.js").WriterStore["HELPER"]} value */
  set HELPER(value) {
    WriterState.HELPER = value;
  },
  get HANDOFF_SEQ() {
    return WriterState.HANDOFF_SEQ;
  },
  /** @param {import("./state.js").WriterStore["HANDOFF_SEQ"]} value */
  set HANDOFF_SEQ(value) {
    WriterState.HANDOFF_SEQ = value;
  },
  get RETURN_ACK() {
    return WriterState.RETURN_ACK;
  },
  /** @param {import("./state.js").WriterStore["RETURN_ACK"]} value */
  set RETURN_ACK(value) {
    WriterState.RETURN_ACK = value;
  },
  get REPORT_RETURN() {
    return WriterState.REPORT_RETURN;
  },
  /** @param {import("./state.js").WriterStore["REPORT_RETURN"]} value */
  set REPORT_RETURN(value) {
    WriterState.REPORT_RETURN = value;
  },
});
