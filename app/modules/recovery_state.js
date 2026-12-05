// @ts-check
/* Device recovery queue, progress and selection coordination. Core retains initialization order. */
import { WriterState } from "./state.js";

/** Accessors over the shared store; frozen so no new keys appear, while each setter still writes the store.
 * @type {Pick<import("./state.js").WriterStore, "RECOVERY" | "RECOVERY_BUSY" | "RECOVERY_NEXT" | "RECOVERY_SELECT_SEQ" | "RECOVERY_SIGNATURES" | "RECOVERY_TIMER">} */
export const recoveryState = Object.freeze({
  get RECOVERY() {
    return WriterState.RECOVERY;
  },
  /** @param {import("./state.js").WriterStore["RECOVERY"]} value */
  set RECOVERY(value) {
    WriterState.RECOVERY = value;
  },
  get RECOVERY_BUSY() {
    return WriterState.RECOVERY_BUSY;
  },
  /** @param {import("./state.js").WriterStore["RECOVERY_BUSY"]} value */
  set RECOVERY_BUSY(value) {
    WriterState.RECOVERY_BUSY = value;
  },
  get RECOVERY_NEXT() {
    return WriterState.RECOVERY_NEXT;
  },
  /** @param {import("./state.js").WriterStore["RECOVERY_NEXT"]} value */
  set RECOVERY_NEXT(value) {
    WriterState.RECOVERY_NEXT = value;
  },
  get RECOVERY_SELECT_SEQ() {
    return WriterState.RECOVERY_SELECT_SEQ;
  },
  /** @param {import("./state.js").WriterStore["RECOVERY_SELECT_SEQ"]} value */
  set RECOVERY_SELECT_SEQ(value) {
    WriterState.RECOVERY_SELECT_SEQ = value;
  },
  get RECOVERY_SIGNATURES() {
    return WriterState.RECOVERY_SIGNATURES;
  },
  /** @param {import("./state.js").WriterStore["RECOVERY_SIGNATURES"]} value */
  set RECOVERY_SIGNATURES(value) {
    WriterState.RECOVERY_SIGNATURES = value;
  },
  get RECOVERY_TIMER() {
    return WriterState.RECOVERY_TIMER;
  },
  /** @param {import("./state.js").WriterStore["RECOVERY_TIMER"]} value */
  set RECOVERY_TIMER(value) {
    WriterState.RECOVERY_TIMER = value;
  },
});
