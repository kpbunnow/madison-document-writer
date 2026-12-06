// @ts-check
/* Accela selection and lookup request coordination. Core retains initialization order. */
import { WriterState } from "./state.js";

/** Frozen accessor shape; setters still write the current backing store.
 * @type {Pick<import("./state.js").WriterStore, "ACC_SELECTION_SERIAL" | "LOOKUP_BUSY" | "LOOKUP_CONTROLLER" | "LOOKUP_ERROR" | "LOOKUP_SERIAL">} */
export const importsState = Object.freeze({
  get ACC_SELECTION_SERIAL() {
    return WriterState.ACC_SELECTION_SERIAL;
  },
  /** @param {import("./state.js").WriterStore["ACC_SELECTION_SERIAL"]} value */
  set ACC_SELECTION_SERIAL(value) {
    WriterState.ACC_SELECTION_SERIAL = value;
  },
  get LOOKUP_BUSY() {
    return WriterState.LOOKUP_BUSY;
  },
  /** @param {import("./state.js").WriterStore["LOOKUP_BUSY"]} value */
  set LOOKUP_BUSY(value) {
    WriterState.LOOKUP_BUSY = value;
  },
  get LOOKUP_CONTROLLER() {
    return WriterState.LOOKUP_CONTROLLER;
  },
  /** @param {import("./state.js").WriterStore["LOOKUP_CONTROLLER"]} value */
  set LOOKUP_CONTROLLER(value) {
    WriterState.LOOKUP_CONTROLLER = value;
  },
  get LOOKUP_ERROR() {
    return WriterState.LOOKUP_ERROR;
  },
  /** @param {import("./state.js").WriterStore["LOOKUP_ERROR"]} value */
  set LOOKUP_ERROR(value) {
    WriterState.LOOKUP_ERROR = value;
  },
  get LOOKUP_SERIAL() {
    return WriterState.LOOKUP_SERIAL;
  },
  /** @param {import("./state.js").WriterStore["LOOKUP_SERIAL"]} value */
  set LOOKUP_SERIAL(value) {
    WriterState.LOOKUP_SERIAL = value;
  },
});
